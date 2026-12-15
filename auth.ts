import NextAuth, { CredentialsSignin } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { verifyAccountPassword } from "@/lib/credentials";
import { resolveSupabaseOAuthAccount } from "@/lib/oauth-account";
import {
  SUPABASE_OAUTH_TOKEN_COOKIE,
  supabaseGetIdentity,
} from "@/lib/supabase-auth";
import { readCookie } from "@/lib/security/cookies";
import { clientIp } from "@/lib/security/client-ip";
import { checkRateLimit } from "@/lib/rate-limit";
import { decryptTotpSecret, verifyTotp } from "@/lib/totp";
import { logger } from "@/lib/logger";

/** Accounts can sign in with their username, email, or legacy platform email. */
const PLATFORM_EMAIL_DOMAIN = "findmaids.sg";
const LEGACY_EMAIL_DOMAIN = "findmaids.ph";
const emailSchema = z.string().email();

/**
 * Failure of the Supabase-hosted Google flow. The `code` is forwarded to the
 * completion page (`?error=CredentialsSignin&code=…`) so it can show the right
 * message instead of a generic credential error.
 */
class SupabaseOAuthError extends CredentialsSignin {
  code: string;

  constructor(code: "oauth_failed" | "account_disabled" | "mfa_required") {
    super(code);
    this.code = code;
  }
}

const credentialsSchema = z.object({
  // Accepts an email address or a username.
  email: z.string().trim().min(1).max(254),
  password: z.string().min(1).max(128),
  totp: z
    .string()
    .regex(/^\d{6}$/)
    .optional()
    .or(z.literal("")),
});

/**
 * Resolves the login handle to an account:
 *   1. `username` column (e.g. attheagency)
 *   2. `<handle>@findmaids.sg`
 *   3. `<handle>@findmaids.ph` (legacy platform accounts)
 * Anything containing "@" is treated as a full email address.
 */
async function findLoginUser(identifier: string) {
  const value = identifier.trim().toLowerCase();
  if (!value) return null;
  if (value.includes("@")) {
    return emailSchema.safeParse(value).success
      ? prisma.user.findUnique({ where: { email: value } })
      : null;
  }
  const byUsername = await prisma.user.findUnique({
    where: { username: value },
  });
  if (byUsername) return byUsername;
  for (const email of [
    `${value}@${PLATFORM_EMAIL_DOMAIN}`,
    `${value}@${LEGACY_EMAIL_DOMAIN}`,
  ]) {
    if (!emailSchema.safeParse(email).success) continue;
    const user = await prisma.user.findUnique({ where: { email } });
    if (user) return user;
  }
  return null;
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  session: { strategy: "jwt", maxAge: 8 * 60 * 60 },
  pages: { signIn: "/login" },
  // Pin secure cookies so the session cookie name — which Auth.js also uses as
  // the JWT encryption salt — is deterministic. Auth.js otherwise derives it from
  // the per-request URL protocol; the deployed Worker sees that protocol
  // inconsistently, so the login callback writes `__Secure-authjs.session-token`
  // while the session read looks for the unprefixed name and returns null,
  // bouncing signed-in users back to /login.
  useSecureCookies: process.env.APP_ENV === "production",
  providers: [
    Credentials({
      credentials: { email: {}, password: {}, totp: {} },
      async authorize(rawCredentials, request) {
        const parsed = credentialsSchema.safeParse(rawCredentials);
        if (!parsed.success) return null;
        const identifier = parsed.data.email.trim().toLowerCase();
        const ip = clientIp(request);
        if (
          !(await checkRateLimit(`login:${ip}:${identifier}`, 10, 900)).allowed
        )
          return null;
        const user = await findLoginUser(identifier);
        if (!user) return null;
        // Supabase Auth verifies the password whenever it is configured (legacy
        // bcrypt-only accounts are checked locally and linked in the background).
        // Every failure below returns null so the form cannot be used to probe
        // which addresses exist.
        if (!(await verifyAccountPassword(user, parsed.data.password)))
          return null;
        // Supabase Auth already enforces email confirmation for linked accounts
        // (the password grant rejects unconfirmed users); mirror that stamp onto
        // the profile. Legacy accounts still wait for the app's own link.
        if (!user.emailVerified) {
          if (user.supabaseUserId) {
            await prisma.user.update({
              where: { id: user.id },
              data: { emailVerified: new Date() },
            });
          } else {
            return null;
          }
        }
        if (user.disabled) return null;
        if (user.role === "ADMIN" && user.totpEnabled) {
          if (!parsed.data.totp || !user.totpSecret) return null;
          let secret: string;
          try {
            secret = decryptTotpSecret(user.totpSecret);
          } catch {
            return null;
          }
          if (!(await verifyTotp(secret, parsed.data.totp))) return null;
        }
        return {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
          adminMfaVerified:
            user.role === "ADMIN" &&
            user.totpEnabled &&
            Boolean(parsed.data.totp),
          adminMfaVerifiedAt:
            user.role === "ADMIN" && user.totpEnabled
              ? (user.totpVerifiedAt?.getTime() ?? null)
              : null,
        };
      },
    }),
    /**
     * Google (and any other dashboard-configured provider) is brokered by
     * Supabase, not by Auth.js: `/api/auth/supabase/google` starts the PKCE
     * redirect and `/api/auth/supabase/callback` stores the proved Supabase
     * access token in a two-minute HttpOnly cookie. This provider trades that
     * token for the app's own session, so roles, `disabled` and admin TOTP keep
     * applying. It is always registered because the credentials are the cookie,
     * not environment variables — without Supabase configured the cookie is
     * never issued and every call fails closed.
     */
    Credentials({
      id: "supabase-oauth",
      name: "Supabase OAuth",
      credentials: {},
      async authorize(_credentials, request) {
        const accessToken = readCookie(request, SUPABASE_OAUTH_TOKEN_COOKIE);
        if (!accessToken) {
          logger.warn({ reason: "missing_access_token_cookie" }, "Supabase OAuth provider: no access token cookie");
          throw new SupabaseOAuthError("oauth_failed");
        }
        // Ask GoTrue instead of trusting the cookie: a deleted or banned
        // identity stops signing in immediately.
        const verified = await supabaseGetIdentity(accessToken);
        if (!verified.ok || !verified.identity?.emailConfirmed) {
          logger.warn({
            reason: "identity_failed",
            error: verified.error,
            emailConfirmed: verified.identity?.emailConfirmed,
          }, "Supabase OAuth provider: identity verification failed");
          throw new SupabaseOAuthError("oauth_failed");
        }
        const account = await resolveSupabaseOAuthAccount(verified.identity);
        if (!account) {
          logger.warn({ reason: "account_resolution_failed", email: verified.identity.email }, "Supabase OAuth provider: account resolution failed");
          throw new SupabaseOAuthError("oauth_failed");
        }
        if (account.disabled) throw new SupabaseOAuthError("account_disabled");
        // Google cannot satisfy the admin TOTP gate, so an administrator with
        // 2FA must use the password form (which asks for the code).
        if (account.role === "ADMIN" && account.totpEnabled)
          throw new SupabaseOAuthError("mfa_required");
        return {
          id: account.id,
          name: account.name,
          email: account.email,
          role: account.role,
          adminMfaVerified: false,
          adminMfaVerifiedAt: null,
        };
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user?.id) {
        token.sub = user.id;
        token.role =
          "role" in user
            ? (user.role as "VISITOR" | "AGENCY" | "STAFF" | "ADMIN")
            : "VISITOR";
        token.adminMfaVerified =
          "adminMfaVerified" in user && user.adminMfaVerified === true;
        token.adminMfaVerifiedAt =
          "adminMfaVerifiedAt" in user &&
          typeof user.adminMfaVerifiedAt === "number"
            ? user.adminMfaVerifiedAt
            : null;
      }
      if (token.sub) {
        const account = await prisma.user.findUnique({
          where: { id: token.sub },
          select: {
            role: true,
            disabled: true,
            totpEnabled: true,
            totpVerifiedAt: true,
            passwordChangedAt: true,
          },
        });
        token.role = account?.role ?? token.role ?? "VISITOR";
        const passwordChangedAfterSession = Boolean(
          account?.passwordChangedAt &&
          token.iat !== undefined &&
          token.iat < Math.floor(account.passwordChangedAt.getTime() / 1000),
        );
        token.disabled =
          (account?.disabled ?? true) || passwordChangedAfterSession;
        if (account?.totpEnabled) {
          token.adminMfaVerified =
            token.adminMfaVerified === true &&
            token.adminMfaVerifiedAt === account.totpVerifiedAt?.getTime();
        }
      }
      return token;
    },
    session({ session, token }) {
      if (session.user) {
        session.user.id = token.sub ?? "";
        session.user.role = token.role ?? "VISITOR";
        session.user.adminMfaVerified = token.adminMfaVerified === true;
        session.user.adminMfaVerifiedAt = token.adminMfaVerifiedAt ?? null;
        if (token.disabled) session.user.name = "Disabled account";
      }
      return session;
    },
  },
});
