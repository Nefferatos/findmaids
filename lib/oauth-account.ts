/**
 * Maps a Supabase Auth identity (Google sign-in) onto the app's `User` profile.
 *
 * Supabase owns the credential; the `User` row keeps the app's own rules —
 * role, `disabled`, admin TOTP and the e-mail verification stamp. Signing in
 * with Google therefore resolves (or creates) exactly one profile:
 *
 *   - a profile already linked to this `auth.users.id` is reused as-is;
 *   - an existing profile with the same verified e-mail is linked, keeping its
 *     role and agency data (Google has proved the address, which is the same
 *     rule the password flow applies for a legacy account);
 *   - otherwise a `VISITOR` profile is created, because Google sign-up never
 *     asks whether the person is an employer or an agency.
 *
 * A profile linked to a *different* Supabase identity is refused rather than
 * overwritten: one e-mail address must never silently take over another
 * account's identity link.
 */
import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";
import type { SupabaseIdentity } from "@/lib/supabase-auth";

export type OAuthAccount = {
  id: string;
  name: string | null;
  email: string;
  role: "VISITOR" | "AGENCY" | "STAFF" | "ADMIN";
  disabled: boolean;
  totpEnabled: boolean;
};

const accountSelect = {
  id: true,
  name: true,
  email: true,
  role: true,
  disabled: true,
  totpEnabled: true,
} as const;

export async function resolveSupabaseOAuthAccount(
  identity: SupabaseIdentity,
): Promise<OAuthAccount | null> {
  const email = identity.email.trim().toLowerCase();
  if (!email) return null;
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    if (existing.supabaseUserId && existing.supabaseUserId !== identity.id) {
      logger.warn(
        { reason: "supabase_identity_conflict" },
        "Refused to link a second Supabase identity to an existing account",
      );
      return null;
    }
    return prisma.user.update({
      where: { id: existing.id },
      data: {
        supabaseUserId: identity.id,
        // Google has verified the address; keep an earlier stamp if present.
        emailVerified:
          existing.emailVerified ??
          (identity.emailConfirmed ? new Date() : null),
        name: existing.name ?? identity.name ?? undefined,
        image: existing.image ?? identity.image ?? undefined,
      },
      select: accountSelect,
    });
  }
  try {
    return await prisma.user.create({
      data: {
        email,
        name: identity.name,
        image: identity.image,
        supabaseUserId: identity.id,
        emailVerified: identity.emailConfirmed ? new Date() : null,
        role: "VISITOR",
      },
      select: accountSelect,
    });
  } catch (error) {
    // Two callbacks for the same address can race; the second one adopts the
    // row the first created instead of failing the sign-in.
    logger.warn(
      { errorType: error instanceof Error ? error.name : "unknown" },
      "Retrying Supabase OAuth profile lookup after a create conflict",
    );
    const retried = await prisma.user.findUnique({ where: { email } });
    if (!retried || retried.supabaseUserId !== identity.id) return null;
    return prisma.user.findUnique({ where: { email }, select: accountSelect });
  }
}
