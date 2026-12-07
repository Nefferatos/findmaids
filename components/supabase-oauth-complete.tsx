"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { signIn } from "next-auth/react";
import { resolvePostLoginPath } from "@/lib/auth-client";

/**
 * Ends the Supabase-hosted Google flow.
 *
 * `/api/auth/supabase/callback` proved the code and left the Supabase access
 * token in a short-lived HttpOnly cookie under `/api/auth`, so this page only
 * asks Auth.js for the app's own session (`supabase-oauth` provider). The token
 * never reaches JavaScript, and the failure codes keep the same messages as the
 * password form.
 */
export function SupabaseOAuthComplete() {
  const router = useRouter();
  const search = useSearchParams();
  const [message, setMessage] = useState("Completing sign-in…");
  // React 19 development builds run effects twice; the exchange must happen once.
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void (async () => {
      try {
        const result = await signIn("supabase-oauth", { redirect: false });
        if (result?.error) {
          const code =
            result.code === "account_disabled" || result.code === "mfa_required"
              ? result.code
              : "oauth_failed";
          setMessage("Signing in did not complete. Redirecting…");
          router.replace(`/login?error=${code}`);
          return;
        }
        const target = await resolvePostLoginPath(search.get("next"));
        router.replace(target);
      } catch {
        setMessage("Signing in did not complete. Redirecting…");
        router.replace("/login?error=oauth_failed");
      } finally {
        // The hand-off token was spent by the call above; delete it now rather
        // than letting it sit until its two-minute expiry.
        await discardHandoff();
      }
    })();
  }, [router, search]);

  return (
    <p
      role="status"
      aria-live="polite"
      className="text-muted-foreground text-sm"
    >
      {message}
    </p>
  );
}

/** Clears the OAuth cookies; the token expires on its own if this fails. */
async function discardHandoff() {
  try {
    await fetch("/api/auth/supabase/forget", {
      method: "POST",
      cache: "no-store",
    });
  } catch {
    // Nothing to recover: the cookie is HttpOnly, path-scoped and short-lived.
  }
}
