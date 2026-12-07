/**
 * Post-sign-in destination shared by the password form and the Supabase Google
 * completion page.
 *
 * An explicit `?callbackUrl=` always wins (validated to a same-site path), and
 * without one the session's own role decides where to go — ADMIN/STAFF to
 * `/admin`, AGENCY to `/agency`, everyone else to the homepage.
 */
import { safeInternalPath } from "@/lib/security/safe-redirect";

export async function resolvePostLoginPath(
  requested: string | null | undefined,
): Promise<string> {
  const path = safeInternalPath(requested, "");
  if (path) return path;
  try {
    const response = await fetch("/api/auth/landing", { cache: "no-store" });
    if (response.ok) {
      const landing = (await response.json()) as { path?: string };
      if (landing.path) return landing.path;
    }
  } catch {
    // Keep the homepage fallback if the lookup fails.
  }
  return "/";
}
