<#
  Live agency-portal health check.

  What it does:
    1. Smoke-tests public endpoints (and unauthenticated agency routes).
    2. Starts `wrangler tail` in the background to capture server errors.
    3. Creates a throwaway agency account, logs in, and hammers the portal
       routes, counting how many times a signed-in request is bounced to /login
       (this is the intermittent-logout symptom).
    4. Stops the tail, prints captured failure signatures, and cleans up the
       throwaway account.

  Usage (from the repo root):
    powershell -ExecutionPolicy Bypass -File .\scripts\portal-check.ps1
    powershell -ExecutionPolicy Bypass -File .\scripts\portal-check.ps1 -Runs 25

  Requirements: .env with DIRECT_URL + SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY,
  and a Cloudflare `wrangler` login. Writes a throwaway production account, so it
  is gated behind CONFIRM_PORTAL_CHECK=yes (set automatically here).
#>
param(
  [int]$Runs = 15,
  [string]$Base = "https://findmaids.findmaids.workers.dev"
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root
$env:CONFIRM_PORTAL_CHECK = "yes"

$Email = "portal-check@findmaids.test"
$Password = "Findmaids-Check-12345"
$CookieJar = Join-Path $PSScriptRoot "cookies.txt"
$TailLog = Join-Path $PSScriptRoot "tail.log"

Write-Host "`n===== 1/5 PUBLIC SMOKE ====="
$smoke = @(
  @("/", 200),
  @("/api/health", 200),
  @("/agencies", 200),
  @("/maids/search", 200),
  @("/login/agency", 200),
  @("/definitely-not-real-xyz", 404)
)
foreach ($s in $smoke) {
  $code = (curl.exe -sS -m 30 -o NUL -w "%{http_code}" "$Base$($s[0])")
  $ok = if ($code -eq $s[1]) { "OK " } else { "FAIL" }
  Write-Host "  $ok $($s[0]) -> $code (expected $($s[1]))"
}

Write-Host "`n===== 2/5 START TAIL ====="
Remove-Item $CookieJar, $TailLog -ErrorAction SilentlyContinue
$tailProc = Start-Process -FilePath "npx.cmd" `
  -ArgumentList "wrangler","tail","findmaids","--format","json" `
  -RedirectStandardOutput $TailLog -RedirectStandardError "$TailLog.err" `
  -PassThru -WindowStyle Hidden
Start-Sleep -Seconds 7

Write-Host "`n===== 3/5 CREATE + LOGIN ====="
npx tsx (Join-Path $PSScriptRoot "portal-check-account.ts") --create

# CSRF + session
$csrfJson = curl.exe -sS -m 30 -c $CookieJar "$Base/api/auth/csrf"
$csrf = ($csrfJson | ConvertFrom-Json).csrfToken
if (-not $csrf) { throw "Could not read csrf token from $csrfJson" }

curl.exe -sS -m 90 -b $CookieJar -c $CookieJar -o NUL `
  -X POST "$Base/api/auth/callback/credentials" `
  -H "Content-Type: application/x-www-form-urlencoded" `
  --data-urlencode "csrfToken=$csrf" `
  --data-urlencode "email=$Email" `
  --data-urlencode "password=$Password"
if (-not (Select-String -Path $CookieJar -Pattern "session-token" -Quiet)) {
  throw "Login failed: no session cookie. Check wrangler tail for the auth error."
}
Write-Host "  logged in as $Email"

Write-Host "`n===== 4/5 HAMMER PORTAL ROUTES (this is the logout test) ====="
$routes = @("/agency", "/agency/profile", "/agency/enquiries", "/agency/maids")
$okCount = 0; $loginBounce = 0; $other = 0
foreach ($route in $routes) {
  $codes = @()
  for ($i = 0; $i -lt $Runs; $i++) {
    $code = (curl.exe -sS -m 30 -b $CookieJar -o NUL -w "%{http_code}" "$Base$route")
    $codes += $code
  }
  $n200 = ($codes | Where-Object { $_ -eq "200" }).Count
  $n307 = ($codes | Where-Object { $_ -eq "307" }).Count
  $okCount += $n200
  $loginBounce += $n307
  $other += ($codes | Where-Object { $_ -ne "200" -and $_ -ne "307" }).Count
  Write-Host ("  {0,-22} 200={1,-3} 307(login)={2,-3}" -f $route, $n200, $n307)
}
$total = $Runs * $routes.Count
Write-Host ""
Write-Host ("  TOTAL: {0}/{1} rendered (200), {2} bounced to login, {3} other" -f $okCount, $total, $loginBounce, $other)

Write-Host "`n===== 5/5 CLEANUP + ERROR SCAN ====="
Stop-Process -Id $tailProc.Id -Force -ErrorAction SilentlyContinue
Get-CimInstance Win32_Process -Filter "name = 'node.exe'" |
  Where-Object { $_.CommandLine -match "wrangler-dist.*tail" } |
  ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }

npx tsx (Join-Path $PSScriptRoot "portal-check-account.ts") --cleanup
Remove-Item $CookieJar -ErrorAction SilentlyContinue

Write-Host "`n  Failure signatures captured while hammering:"
$patterns = "timeout exceeded when trying to connect", "JWTSessionError", "exceededCpu", "prisma:error"
$found = $null
foreach ($p in $patterns) {
  $hits = (Select-String -Path $TailLog -Pattern $p -ErrorAction SilentlyContinue).Count
  if ($hits) { Write-Host "    [$hits] $p"; $found = $true }
}
if (-not $found) { Write-Host "    (none)" }
Write-Host "  Full tail captured in $TailLog"