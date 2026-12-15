/**
 * Supabase Auth (GoTrue) client used for sign-up, sign-in and password changes.
 *
 * Supabase owns the credentials: registration creates an `auth.users` row, a
 * sign-in is a password grant, Google sign-in is the same `/authorize` +
 * PKCE flow the Supabase JavaScript client runs (performed server-side, so no
 * project key reaches the browser), and new passwords are written through the
 * Admin API. The app still issues its own JWT session (`auth.ts`), so roles,
 * admin TOTP, impersonation and the `disabled` / `passwordChangedAt` gates keep
 * working unchanged. `User.supabaseUserId` links a profile row to its Supabase
 * identity.
 *
 * Requests are plain `fetch` calls (the same approach as `lib/storage.ts`)
 * instead of `@supabase/supabase-js`: the Worker bundle stays small and no key
 * ever reaches the browser.
 *
 * Configuration (see `.env.example`):
 *   SUPABASE_URL                 e.g. https://<project-ref>.supabase.co
 *   SUPABASE_ANON_KEY            public key for the password grant and OAuth
 *   SUPABASE_PUBLISHABLE_KEY     accepted alias for the newer sb_publishable_… key
 *   SUPABASE_SERVICE_ROLE_KEY    Admin API only (create/update/delete identities)
 *   SUPABASE_AUTH_DISABLED       "true" falls back to the local bcrypt path
 *                                (used by the display-only E2E run)
 *
 * Google login additionally needs Authentication > Providers > Google enabled
 * in the Supabase project (with the Google client id/secret stored there), and
 * `NEXT_PUBLIC_GOOGLE_AUTH_ENABLED=true` at build time so the forms render the
 * button.
 */
import { logger } from "@/lib/logger";
import { runtimeEnv } from "@/lib/runtime-env";

const AUTH_TIMEOUT_MS = 8_000;
/** `GET /admin/users` is paged; this caps the fallback lookup for legacy rows. */
const USERS_PAGE_SIZE = 200;
const USERS_MAX_PAGES = 10;

export type SupabaseAuthError =
  | "email_exists"
  | "invalid_credentials"
  | "email_not_confirmed"
  /** Authentication > Providers > Email is switched off for the project. */
  | "email_provider_disabled"
  /** Authentication > Providers > Google is switched off for the project. */
  | "provider_disabled"
  | "not_configured"
  | "unavailable";

/**
 * Result of a Supabase Auth call. Exactly one of `userId` (success) or `error`
 * (failure) is set; the fields are optional rather than a discriminated union
 * because this project compiles with `strict: false`, where `ok: true|false`
 * would not narrow.
 */
export type SupabaseUserResult = {
  ok: boolean;
  userId?: string;
  error?: SupabaseAuthError;
};

/** OAuth providers this app can start through the Supabase project. */
export type SupabaseOAuthProvider = "google" | "facebook";

/**
 * Cookies that carry the one-time OAuth hand-off. They all live under
 * `/api/auth` so they are never sent to application routes, and every one of
 * them is HttpOnly.
 *
 *   verifier → PKCE `code_verifier` for `/authorize` (10 min, one use)
 *   next     → post-login destination chosen by the browser (10 min)
 *   token    → Supabase access token proved by the callback, read by the
 *              Auth.js provider and discarded after 2 min
 */
export const SUPABASE_OAUTH_VERIFIER_COOKIE = "fm-sb-oauth-verifier";
export const SUPABASE_OAUTH_NEXT_COOKIE = "fm-sb-oauth-next";
export const SUPABASE_OAUTH_TOKEN_COOKIE = "fm-sb-access-token";

/** The parts of a Supabase Auth identity that map onto a `User` row. */
export type SupabaseIdentity = {
  id: string;
  email: string;
  name: string | null;
  image: string | null;
  emailConfirmed: boolean;
};

/** Result of an OAuth code exchange or an access-token lookup. */
export type SupabaseIdentityResult = {
  ok: boolean;
  identity?: SupabaseIdentity;
  accessToken?: string;
  error?: SupabaseAuthError;
};

/**
 * GoTrue base URL. The configured project URL is validated rather than trusted:
 * a typo (or a scheme that `fetch` should never follow) disables the integration
 * and falls back to the local bcrypt path instead of sending credentials to an
 * unexpected destination.
 */
function authBaseUrl(): string | null {
  const raw = process.env.SUPABASE_URL?.trim();
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    return `${url.origin}/auth/v1`;
  } catch {
    return null;
  }
}

/**
 * Documented placeholders must be treated as absent. A non-empty placeholder
 * (e.g. `<paste-your-supabase-anon-key-here>`) otherwise defeats the
 * anon→service-role fallback in `apiKey()` and — because a placeholder is not a
 * real GoTrue key — makes every password grant fail with 401, which surfaces to
 * users as the generic "incorrect email or password" message.
 */
const PLACEHOLDER_MARKERS = [
  "paste-your",
  "replace-with",
  "changeme",
  "your-secret",
  "your-anon",
  "your-supabase",
];

function isPlaceholder(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  if (trimmed.startsWith("<") || trimmed.endsWith(">")) return true;
  const lowered = trimmed.toLowerCase();
  return PLACEHOLDER_MARKERS.some((marker) => lowered.includes(marker));
}

function firstRealKey(...values: Array<string | undefined>): string | null {
  for (const raw of values) {
    const value = raw?.trim();
    if (value && !isPlaceholder(value)) return value;
  }
  return null;
}

function serviceKey(): string | null {
  return firstRealKey(process.env.SUPABASE_SERVICE_ROLE_KEY);
}

/**
 * Public API key, used for every ordinary authentication request (password
 * grant, OAuth code exchange, token lookup). The legacy `anon` JWT and the newer
 * `sb_publishable_…` key are both accepted; `NEXT_PUBLIC_*` aliases let a single
 * public value serve the (server-only) auth calls.
 */
function publicKey(): string | null {
  return firstRealKey(
    process.env.SUPABASE_ANON_KEY,
    process.env.SUPABASE_PUBLISHABLE_KEY,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  );
}

let warnedAboutServiceKey = false;

/**
 * The `apikey` for GoTrue.
 *
 * A public key is always preferred. The service-role key is only a last resort
 * for deployments that have not set one yet: it is a server-side secret, so it
 * is never exposed, but it grants far more privilege than a sign-in needs. The
 * fallback logs once so the operator can add `SUPABASE_ANON_KEY`; it never
 * changes the answer returned to the caller.
 */
function apiKey(): string | null {
  const key = publicKey();
  if (key) return key;
  const fallback = serviceKey();
  if (fallback && !warnedAboutServiceKey) {
    warnedAboutServiceKey = true;
    logger.warn(
      "Supabase Auth is using the service-role key as its API key; set SUPABASE_ANON_KEY (or SUPABASE_PUBLISHABLE_KEY) so sign-in requests carry the public key",
    );
  }
  return fallback;
}

/**
 * New Supabase keys (`sb_publishable_…`, `sb_secret_…`) are opaque strings, not
 * JWTs. GoTrue wants them in `apikey` only; sending one as `Authorization:
 * Bearer` makes it look like a session token and is rejected. Legacy
 * `anon`/`service_role` keys are JWTs and are safe to send both ways.
 */
function canSendAsBearer(key: string): boolean {
  return !/^sb_(?:publishable|secret)_/.test(key);
}

/** True when Supabase Auth should handle sign-up/sign-in for this deployment. */
export function supabaseAuthEnabled(): boolean {
  if (process.env.SUPABASE_AUTH_DISABLED?.trim().toLowerCase() === "true")
    return false;
  return Boolean(authBaseUrl() && apiKey());
}

type AuthResponse = { status: number; payload: Record<string, unknown> };

async function authRequest(
  path: string,
  init: {
    method: "GET" | "POST" | "PUT" | "DELETE";
    key: string;
    body?: unknown;
    /** Uses the caller's access token instead of the project key. */
    bearerToken?: string;
  },
): Promise<AuthResponse | null> {
  const base = authBaseUrl();
  if (!base) return null;
  // A caller token wins; otherwise a legacy JWT key doubles as the bearer, and an
  // opaque publishable key travels only in `apikey`.
  const bearer =
    init.bearerToken ?? (canSendAsBearer(init.key) ? init.key : null);
  try {
    const response = await fetch(`${base}${path}`, {
      method: init.method,
      headers: {
        apikey: init.key,
        ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
        ...(init.body === undefined
          ? {}
          : { "Content-Type": "application/json" }),
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      cache: "no-store",
      // A hung identity provider must not hold a sign-in open forever.
      signal: AbortSignal.timeout(AUTH_TIMEOUT_MS),
    });
    const payload = (await response.json().catch(() => ({}))) as Record<
      string,
      unknown
    >;
    return { status: response.status, payload };
  } catch {
    return null;
  }
}

function errorText(payload: Record<string, unknown>): string {
  return ["error_code", "error", "error_description", "msg", "message"]
    .map((key) => payload[key])
    .filter((value): value is string => typeof value === "string")
    .join(" ")
    .toLowerCase();
}

/** Safe diagnostic log for OAuth flow — no secrets or tokens are logged. */
function oauthDebug(
  stage: string,
  info: {
    ok?: boolean;
    error?: string;
    status?: number;
    hasToken?: boolean;
    emailConfirmed?: boolean;
  },
): void {
  logger.debug(
    {
      stage,
      ok: info.ok,
      error: info.error,
      status: info.status,
      hasToken: info.hasToken,
      emailConfirmed: info.emailConfirmed,
    },
    "Supabase OAuth diagnostic",
  );
}

function toError(
  payload: Record<string, unknown>,
  status: number,
): SupabaseAuthError {
  const text = errorText(payload);
  if (
    text.includes("email_provider_disabled") ||
    text.includes("email logins are disabled")
  )
    return "email_provider_disabled";
  if (
    text.includes("provider is not enabled") ||
    text.includes("unsupported provider")
  )
    return "provider_disabled";
  if (text.includes("already") || text.includes("exists"))
    return "email_exists";
  if (text.includes("not confirmed") || text.includes("email_not_confirmed"))
    return "email_not_confirmed";
  if (
    text.includes("invalid") ||
    status === 400 ||
    status === 401 ||
    status === 403
  )
    return "invalid_credentials";
  return "unavailable";
}

function userIdFrom(payload: Record<string, unknown>): string | null {
  const direct = payload.id;
  if (typeof direct === "string") return direct;
  const user = payload.user;
  if (user && typeof user === "object") {
    const id = (user as { id?: unknown }).id;
    if (typeof id === "string") return id;
  }
  return null;
}

/**
 * Creates the Supabase identity for an account.
 *
 * `emailConfirm` defaults to `true` (legacy account linking, where the password
 * was just proved, so the identity is confirmed immediately). The sign-up flow
 * passes `false` so Supabase sends its own confirmation email and gates sign-in
 * on that confirmation.
 */
export async function supabaseCreateUser(input: {
  email: string;
  password: string;
  name?: string | null;
  accountType?: "employer" | "agency";
  emailConfirm?: boolean;
}): Promise<SupabaseUserResult> {
  const key = serviceKey();
  if (!supabaseAuthEnabled() || !key)
    return { ok: false, error: "not_configured" };
  const result = await authRequest("/admin/users", {
    method: "POST",
    key,
    body: {
      email: input.email,
      password: input.password,
      email_confirm: input.emailConfirm ?? true,
      user_metadata: {
        name: input.name ?? null,
        account_type: input.accountType ?? null,
      },
    },
  });
  if (!result) return { ok: false, error: "unavailable" };
  const userId = userIdFrom(result.payload);
  if (result.status < 300 && userId) return { ok: true, userId };
  return { ok: false, error: toError(result.payload, result.status) };
}

/** Verifies an email/password pair with Supabase (`grant_type=password`). */
export async function supabasePasswordGrant(input: {
  email: string;
  password: string;
}): Promise<SupabaseUserResult> {
  const key = apiKey();
  if (!supabaseAuthEnabled() || !key)
    return { ok: false, error: "not_configured" };
  const result = await authRequest("/token?grant_type=password", {
    method: "POST",
    key,
    body: { email: input.email, password: input.password },
  });
  if (!result) return { ok: false, error: "unavailable" };
  const userId = userIdFrom(result.payload);
  if (result.status < 300 && userId) return { ok: true, userId };
  return { ok: false, error: toError(result.payload, result.status) };
}

/**
 * Finds an identity by e-mail through the Admin API. Only used while linking an
 * account that predates the integration (the common path is a stored
 * `User.supabaseUserId`).
 */
export async function supabaseFindUserIdByEmail(
  email: string,
): Promise<string | null> {
  const key = serviceKey();
  if (!key) return null;
  const wanted = email.trim().toLowerCase();
  for (let page = 1; page <= USERS_MAX_PAGES; page += 1) {
    const result = await authRequest(
      `/admin/users?page=${page}&per_page=${USERS_PAGE_SIZE}`,
      { method: "GET", key },
    );
    if (!result || result.status >= 300) return null;
    const users = Array.isArray(result.payload.users)
      ? (result.payload.users as Array<Record<string, unknown>>)
      : [];
    const match = users.find(
      (user) =>
        typeof user.email === "string" && user.email.toLowerCase() === wanted,
    );
    if (match && typeof match.id === "string") return match.id;
    if (users.length < USERS_PAGE_SIZE) return null;
  }
  return null;
}

/** Sets a new password for an existing Supabase identity. */
export async function supabaseSetPassword(
  userId: string,
  password: string,
): Promise<boolean> {
  const key = serviceKey();
  if (!key || !userId) return false;
  const result = await authRequest(
    `/admin/users/${encodeURIComponent(userId)}`,
    { method: "PUT", key, body: { password } },
  );
  return Boolean(result && result.status < 300);
}

/**
 * Asks Supabase to (re)send the signup confirmation email for an identity the
 * Admin API just created.
 *
 * The Admin API stores credentials but never sends mail, so without this the
 * account stays unconfirmed, the password grant rejects it as
 * `email_not_confirmed`, and sign-in fails with "incorrect email or password".
 * `/resend` is the native way to trigger that email so Supabase stays the
 * single source of truth for the whole authentication flow (including mail).
 */
export async function supabaseResendConfirmation(email: string): Promise<boolean> {
  const key = apiKey();
  if (!supabaseAuthEnabled() || !key) return false;
  const result = await authRequest("/resend", {
    method: "POST",
    key,
    body: { type: "signup", email },
  });
  // A 2xx from /resend means Supabase accepted the request and handed the
  // confirmation email to its mailer (no response body carries a result).
  return Boolean(result && result.status < 300);
}

/** Removes an identity, e.g. to roll back a half-finished registration. */
export async function supabaseDeleteUser(userId: string): Promise<boolean> {
  const key = serviceKey();
  if (!key || !userId) return false;
  const result = await authRequest(
    `/admin/users/${encodeURIComponent(userId)}`,
    { method: "DELETE", key },
  );
  return Boolean(result && (result.status < 300 || result.status === 404));
}

/**
 * OAuth (Google) through the Supabase project.
 *
 * The flow mirrors `supabase.auth.signInWithOAuth()` + `exchangeCodeForSession()`
 * with the PKCE flow type, but runs on the server:
 *
 *   1. `GET /auth/v1/authorize` → Google consent screen
 *   2. Google → Supabase → `/api/auth/supabase/callback?code=…`
 *   3. `POST /auth/v1/token?grant_type=pkce` proves the code belongs to this
 *      browser (the verifier never leaves its HttpOnly cookie)
 *   4. `GET /auth/v1/user` confirms the identity, then Auth.js issues the
 *      app's own session for the linked `User` row.
 */

function base64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary)
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

/**
 * PKCE verifier/challenge pair. 32 random bytes keep the verifier in the
 * 43–128 character range RFC 7636 allows, and SHA-256 gives the `S256`
 * challenge Supabase expects.
 */
export async function createPkcePair(): Promise<{
  verifier: string;
  challenge: string;
}> {
  const verifier = base64Url(crypto.getRandomValues(new Uint8Array(32)));
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(verifier),
  );
  return { verifier, challenge: base64Url(new Uint8Array(digest)) };
}

/**
 * The Supabase `/authorize` URL for a dashboard-configured provider. Returns
 * null when the project is not configured, which lets the caller answer with a
 * normal login-page error instead of a broken redirect.
 */
export function supabaseAuthorizeUrl(input: {
  provider: SupabaseOAuthProvider;
  redirectTo: string;
  codeChallenge: string;
}): string | null {
  const base = authBaseUrl();
  if (!base || !supabaseAuthEnabled()) return null;
  const params = new URLSearchParams({
    provider: input.provider,
    redirect_to: input.redirectTo,
    code_challenge: input.codeChallenge,
    code_challenge_method: "s256",
  });
  return `${base}/authorize?${params.toString()}`;
}

/**
 * Absolute URL of `/api/auth/supabase/callback` for this deployment.
 *
 * `NEXT_PUBLIC_*` reads are inlined by Next at build time, so on a Worker they
 * would describe the build machine (localhost) rather than the deployed site.
 * `runtimeEnv` reads through `globalThis.process` and therefore resolves the
 * value OpenNext writes into the Worker at runtime; the request origin is the
 * last resort for a deployment with no configured public URL.
 */
export function supabaseOAuthCallbackUrl(request: Request): string {
  const configured =
    runtimeEnv("NEXT_PUBLIC_SITE_URL") ??
    runtimeEnv("NEXTAUTH_URL") ??
    runtimeEnv("AUTH_URL");
  if (configured) {
    try {
      return new URL("/api/auth/supabase/callback", configured).toString();
    } catch {
      // Malformed value: fall through to the request origin.
    }
  }
  return new URL(
    "/api/auth/supabase/callback",
    new URL(request.url).origin,
  ).toString();
}

function metadataText(
  metadata: Record<string, unknown>,
  keys: string[],
): string | null {
  for (const key of keys) {
    const value = metadata[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return null;
}

/**
 * Normalises the GoTrue user object. Google identities carry their display name
 * and picture in `user_metadata`; `email_confirmed_at` is set by Supabase once
 * the provider vouches for the address.
 */
function identityFrom(
  payload: Record<string, unknown>,
): SupabaseIdentity | null {
  const source =
    payload.user && typeof payload.user === "object"
      ? (payload.user as Record<string, unknown>)
      : payload;
  const id = typeof source.id === "string" ? source.id : null;
  const email =
    typeof source.email === "string" ? source.email.trim().toLowerCase() : "";
  if (!id || !email) return null;
  const metadata =
    source.user_metadata && typeof source.user_metadata === "object"
      ? (source.user_metadata as Record<string, unknown>)
      : {};
  return {
    id,
    email,
    name: metadataText(metadata, ["name", "full_name", "display_name"]),
    image: metadataText(metadata, ["avatar_url", "picture"]),
    emailConfirmed:
      typeof source.email_confirmed_at === "string" &&
      source.email_confirmed_at.length > 0,
  };
}

/** Exchanges the callback `code` for a Supabase session (`grant_type=pkce`). */
export async function supabaseExchangeCode(input: {
  code: string;
  codeVerifier: string;
}): Promise<SupabaseIdentityResult> {
  const key = apiKey();
  if (!supabaseAuthEnabled() || !key)
    return { ok: false, error: "not_configured" };
  if (!input.code || !input.codeVerifier)
    return { ok: false, error: "invalid_credentials" };
  const result = await authRequest("/token?grant_type=pkce", {
    method: "POST",
    key,
    body: { auth_code: input.code, code_verifier: input.codeVerifier },
  });
  if (!result) {
    oauthDebug("exchange_code", { ok: false, error: "unavailable" });
    return { ok: false, error: "unavailable" };
  }
  const identity = identityFrom(result.payload);
  const accessToken =
    typeof result.payload.access_token === "string"
      ? result.payload.access_token
      : null;
  if (result.status < 300 && identity && accessToken) {
    oauthDebug("exchange_code", { ok: true, status: result.status });
    return { ok: true, identity, accessToken };
  }
  oauthDebug("exchange_code", {
    ok: false,
    error: toError(result.payload, result.status),
    status: result.status,
  });
  return { ok: false, error: toError(result.payload, result.status) };
}

/**
 * Resolves the identity behind an access token. The callback route re-checks
 * the token it just received, and the Auth.js provider trusts only a token that
 * GoTrue still accepts (a deleted or banned identity stops signing in at once).
 */
export async function supabaseGetIdentity(
  accessToken: string,
): Promise<SupabaseIdentityResult> {
  const key = apiKey();
  if (!supabaseAuthEnabled() || !key)
    return { ok: false, error: "not_configured" };
  if (!accessToken) return { ok: false, error: "invalid_credentials" };
  const result = await authRequest("/user", {
    method: "GET",
    key,
    bearerToken: accessToken,
  });
  if (!result) {
    oauthDebug("get_identity", { ok: false, error: "unavailable", hasToken: !!accessToken });
    return { ok: false, error: "unavailable" };
  }
  const identity = identityFrom(result.payload);
  if (result.status < 300 && identity) {
    oauthDebug("get_identity", {
      ok: true,
      status: result.status,
      hasToken: !!accessToken,
      emailConfirmed: identity.emailConfirmed,
    });
    return { ok: true, identity, accessToken };
  }
  oauthDebug("get_identity", {
    ok: false,
    error: toError(result.payload, result.status),
    status: result.status,
    hasToken: !!accessToken,
    emailConfirmed: identity?.emailConfirmed,
  });
  return { ok: false, error: toError(result.payload, result.status) };
}
