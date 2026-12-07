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
 * Starts the Facebook sign-in that is configured in Supabase (Authentication >
 * Providers > Facebook). Mirrors the Google route: Supabase performs the OAuth
 * dance, and the one-time PKCE verifier + `?next=` destination stay in HttpOnly
 * cookies scoped to `/api/auth`.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const next = safeInternalPath(url.searchParams.get("next"), "");
  const unavailable = new URL("/login?error=oauth_unavailable", url.origin);

  const { verifier, challenge } = await createPkcePair();
  const callbackUrl = supabaseOAuthCallbackUrl(request);
  logger.debug({ stage: "facebook_oauth_start", callbackUrl }, "Supabase Facebook OAuth: starting authorization");
  const authorizeUrl = supabaseAuthorizeUrl({
    provider: "facebook",
    redirectTo: callbackUrl,
    codeChallenge: challenge,
  });
  if (!authorizeUrl) {
    logger.warn({ stage: "facebook_oauth_start", reason: "authorize_url_null" }, "Supabase Facebook OAuth: authorize URL is null");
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