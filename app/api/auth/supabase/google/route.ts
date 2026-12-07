import { NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { safeInternalPath } from "@/lib/security/safe-redirect";
import {
  SUPABASE_OAUTH_NEXT_COOKIE,
  SUPABASE_OAUTH_VERIFIER_COOKIE,
  createPkcePair,
  supabaseAuthorizeUrl,
  supabaseOAuthCallbackUrl,
} from "@/lib/supabase-auth";

/**
 * Starts the Google sign-in that is configured in Supabase (Authentication >
 * Providers > Google).
 *
 * Supabase performs the OAuth dance, so this app never needs the Google client
 * id or secret. The PKCE verifier stays in an HttpOnly cookie that only
 * `/api/auth/*` receives, and the destination the user asked for is stored next
 * to it so the callback cannot be pointed at an external site.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  // Empty means "let the session's role decide after sign-in" (the completion
  // page then asks /api/auth/landing), exactly like the password form.
  const next = safeInternalPath(url.searchParams.get("next"), "");
  const unavailable = new URL("/login?error=oauth_unavailable", url.origin);

  const { verifier, challenge } = await createPkcePair();
  const callbackUrl = supabaseOAuthCallbackUrl(request);
  logger.debug({ stage: "google_oauth_start", callbackUrl }, "Supabase Google OAuth: starting authorization");
  const authorizeUrl = supabaseAuthorizeUrl({
    provider: "google",
    // Resolved at request time: a build-time NEXT_PUBLIC_* value would point at
    // the build machine (localhost) when this bundle runs on Cloudflare Workers.
    redirectTo: callbackUrl,
    codeChallenge: challenge,
  });
  if (!authorizeUrl) {
    logger.warn({ stage: "google_oauth_start", reason: "authorize_url_null" }, "Supabase Google OAuth: authorize URL is null");
    return NextResponse.redirect(unavailable);
  }

  const response = NextResponse.redirect(authorizeUrl);
  const options = {
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/api/auth",
    maxAge: 600,
    secure: url.protocol === "https:",
  };
  response.cookies.set(SUPABASE_OAUTH_VERIFIER_COOKIE, verifier, options);
  if (next) response.cookies.set(SUPABASE_OAUTH_NEXT_COOKIE, next, options);
  return response;
}
