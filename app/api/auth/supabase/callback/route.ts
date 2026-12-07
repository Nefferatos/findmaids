import { NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { readCookie } from "@/lib/security/cookies";
import { safeInternalPath } from "@/lib/security/safe-redirect";
import {
  SUPABASE_OAUTH_NEXT_COOKIE,
  SUPABASE_OAUTH_TOKEN_COOKIE,
  SUPABASE_OAUTH_VERIFIER_COOKIE,
  supabaseExchangeCode,
  supabaseGetIdentity,
} from "@/lib/supabase-auth";

/**
 * Supabase redirects here after Google approves the sign-in.
 *
 * The `code` is exchanged server-side with the PKCE verifier from its cookie, so
 * an intercepted callback URL is useless without that cookie. The proved
 * Supabase access token then moves into a two-minute HttpOnly cookie for
 * `/api/auth/*`, and the browser lands on `/auth/supabase/complete`, where
 * Auth.js issues the app's own session for the linked profile.
 */
const CLEARED = { maxAge: 0 } as const;

function redirect(request: Request, path: string) {
  return NextResponse.redirect(new URL(path, new URL(request.url).origin));
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const providerError =
    url.searchParams.get("error") ?? url.searchParams.get("error_description");
  const verifier = readCookie(request, SUPABASE_OAUTH_VERIFIER_COOKIE);

  const fail = (reason: string) => {
    logger.warn({ reason }, "Supabase OAuth sign-in did not complete");
    const response = redirect(request, "/login?error=oauth_failed");
    response.cookies.set(SUPABASE_OAUTH_VERIFIER_COOKIE, "", {
      path: "/api/auth",
      ...CLEARED,
    });
    response.cookies.set(SUPABASE_OAUTH_NEXT_COOKIE, "", {
      path: "/api/auth",
      ...CLEARED,
    });
    return response;
  };

  if (providerError) {
    logger.warn({ reason: "provider_error", providerError }, "Supabase OAuth provider error");
    return fail("provider_error");
  }
  if (!code || !verifier) {
    logger.warn({ reason: "missing_code_or_verifier", hasCode: !!code, hasVerifier: !!verifier }, "Supabase OAuth missing code or verifier");
    return fail("missing_code_or_verifier");
  }

  const exchanged = await supabaseExchangeCode({
    code,
    codeVerifier: verifier,
  });
  if (!exchanged.ok || !exchanged.accessToken) {
    logger.warn({ reason: "exchange_failed", error: exchanged.error }, "Supabase OAuth code exchange failed");
    return fail(exchanged.error ?? "exchange_failed");
  }

  // Re-read the identity with the freshly issued token: only an address Supabase
  // has confirmed may become (or stay) an app account.
  const verified = await supabaseGetIdentity(exchanged.accessToken);
  if (!verified.ok || !verified.identity?.emailConfirmed) {
    logger.warn({
      reason: "identity_unconfirmed",
      error: verified.error,
      emailConfirmed: verified.identity?.emailConfirmed,
    }, "Supabase OAuth identity verification failed");
    return fail(verified.error ?? "identity_unconfirmed");
  }

  const next = safeInternalPath(
    readCookie(request, SUPABASE_OAUTH_NEXT_COOKIE),
    "",
  );
  const response = redirect(
    request,
    next
      ? `/auth/supabase/complete?next=${encodeURIComponent(next)}`
      : "/auth/supabase/complete",
  );
  const secure = url.protocol === "https:";
  response.cookies.set(SUPABASE_OAUTH_TOKEN_COOKIE, exchanged.accessToken, {
    httpOnly: true,
    sameSite: "lax",
    path: "/api/auth",
    maxAge: 120,
    secure,
  });
  // One-time values: the verifier must not outlive the exchange.
  response.cookies.set(SUPABASE_OAUTH_VERIFIER_COOKIE, "", {
    path: "/api/auth",
    ...CLEARED,
  });
  response.cookies.set(SUPABASE_OAUTH_NEXT_COOKIE, "", {
    path: "/api/auth",
    ...CLEARED,
  });
  return response;
}
