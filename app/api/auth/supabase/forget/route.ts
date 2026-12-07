import { NextResponse } from "next/server";
import { isSameOriginMutation } from "@/lib/security/request-guards";
import {
  SUPABASE_OAUTH_NEXT_COOKIE,
  SUPABASE_OAUTH_TOKEN_COOKIE,
  SUPABASE_OAUTH_VERIFIER_COOKIE,
} from "@/lib/supabase-auth";

/**
 * Discards the one-time OAuth hand-off once the completion page has used it.
 *
 * The Supabase access token is only needed for the single `signIn` call, so the
 * browser drops it (plus any leftover PKCE values) immediately instead of
 * letting it sit until its two-minute expiry. Deleting cookies is a mutation
 * that carries credentials, so it also passes the same-origin check used by the
 * other cookie-writing routes.
 */
export async function POST(request: Request) {
  const url = new URL(request.url);
  if (
    !isSameOriginMutation({
      origin: request.headers.get("origin"),
      fetchSite: request.headers.get("sec-fetch-site"),
      expectedOrigin: url.origin,
      hasCookie: request.headers.has("cookie"),
    })
  )
    return NextResponse.json(
      { error: "Cross-site request rejected." },
      { status: 403 },
    );

  const response = NextResponse.json({ ok: true });
  const expiry = {
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/api/auth",
    maxAge: 0,
    secure: url.protocol === "https:",
  };
  for (const name of [
    SUPABASE_OAUTH_TOKEN_COOKIE,
    SUPABASE_OAUTH_VERIFIER_COOKIE,
    SUPABASE_OAUTH_NEXT_COOKIE,
  ])
    response.cookies.set(name, "", expiry);
  return response;
}
