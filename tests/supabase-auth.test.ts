import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { hash } from "bcryptjs";
import type { PrismaClient } from "@/lib/generated/prisma/client";
import {
  createPkcePair,
  supabaseAuthEnabled,
  supabaseAuthorizeUrl,
  supabaseCreateUser,
  supabaseDeleteUser,
  supabaseExchangeCode,
  supabaseFindUserIdByEmail,
  supabaseResendConfirmation,
  supabaseGetIdentity,
  supabaseOAuthCallbackUrl,
  supabasePasswordGrant,
  supabaseSetPassword,
} from "@/lib/supabase-auth";

/**
 * Supabase Auth credentials: the GoTrue calls plus the bcrypt fallback/linking
 * policy in `lib/credentials.ts`.
 *
 * `fetch` is always stubbed — these tests must never reach the real Supabase
 * project, and `vitest.config.mts` pins SUPABASE_AUTH_DISABLED for the rest of
 * the suite.
 */
process.env.PRISMA_MOCK = "true";
delete process.env.PRISMA_MOCK_FILE;

type Reply = { status?: number; body?: unknown };
type FetchCall = { url: string; init: RequestInit };

const authEnvKeys = [
  "SUPABASE_URL",
  "SUPABASE_ANON_KEY",
  "SUPABASE_PUBLISHABLE_KEY",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
  "SUPABASE_AUTH_DISABLED",
] as const;
const savedEnv = Object.fromEntries(
  authEnvKeys.map((key) => [key, process.env[key]]),
) as Record<(typeof authEnvKeys)[number], string | undefined>;

function configureSupabase(overrides: Record<string, string | undefined> = {}) {
  process.env.SUPABASE_URL = "https://project.supabase.co";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-key";
  process.env.SUPABASE_ANON_KEY = "anon-key";
  delete process.env.SUPABASE_PUBLISHABLE_KEY;
  delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  delete process.env.SUPABASE_AUTH_DISABLED;
  for (const [key, value] of Object.entries(overrides)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}

function stubFetch(replies: Reply[]) {
  const calls: FetchCall[] = [];
  const queue = [...replies];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(url), init: init ?? {} });
      const reply = queue.shift() ?? {
        status: 500,
        body: { message: "unexpected request" },
      };
      return new Response(JSON.stringify(reply.body ?? {}), {
        status: reply.status ?? 200,
        headers: { "Content-Type": "application/json" },
      });
    }),
  );
  return calls;
}

function bodyOf(call: FetchCall) {
  return JSON.parse(String(call.init.body ?? "{}")) as Record<string, unknown>;
}

function headersOf(call: FetchCall) {
  return (call.init.headers ?? {}) as Record<string, string>;
}

const password = "Valid-test-password-821!";
let prisma: PrismaClient;
let credentials: typeof import("@/lib/credentials");
let oauthAccounts: typeof import("@/lib/oauth-account");

beforeAll(async () => {
  ({ prisma } = await import("@/lib/prisma"));
  credentials = await import("@/lib/credentials");
  oauthAccounts = await import("@/lib/oauth-account");
});

beforeEach(() => {
  configureSupabase();
});

afterEach(async () => {
  vi.unstubAllGlobals();
  await prisma.user.deleteMany({});
});

afterAll(() => {
  for (const key of authEnvKeys) {
    const value = savedEnv[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

describe("supabase auth configuration", () => {
  it("is disabled when the project is not configured", () => {
    configureSupabase({ SUPABASE_URL: undefined });
    expect(supabaseAuthEnabled()).toBe(false);
  });

  it("is disabled when the project URL is malformed or not http(s)", () => {
    configureSupabase({ SUPABASE_URL: "not-a-url" });
    expect(supabaseAuthEnabled()).toBe(false);
    configureSupabase({ SUPABASE_URL: "file:///etc/passwd" });
    expect(supabaseAuthEnabled()).toBe(false);
  });

  it("can be switched off for offline runs even with credentials present", () => {
    configureSupabase({ SUPABASE_AUTH_DISABLED: "true" });
    expect(supabaseAuthEnabled()).toBe(false);
  });

  it("is enabled with a project URL and a key", () => {
    expect(supabaseAuthEnabled()).toBe(true);
  });
});

describe("supabase users", () => {
  it("creates a confirmed identity by default for legacy linking", async () => {
    const calls = stubFetch([{ status: 200, body: { id: "auth-user-1" } }]);

    await expect(
      supabaseCreateUser({
        email: "employer@example.test",
        password,
        name: "Employer",
        accountType: "employer",
      }),
    ).resolves.toEqual({ ok: true, userId: "auth-user-1" });

    expect(calls[0].url).toBe(
      "https://project.supabase.co/auth/v1/admin/users",
    );
    expect(calls[0].init.method).toBe("POST");
    expect(headersOf(calls[0]).apikey).toBe("service-role-key");
    expect(headersOf(calls[0]).Authorization).toBe("Bearer service-role-key");
    expect(bodyOf(calls[0])).toMatchObject({
      email: "employer@example.test",
      // Default: confirmed immediately (legacy account auto-linking).
      email_confirm: true,
      user_metadata: { name: "Employer", account_type: "employer" },
    });
  });

  it("creates an unconfirmed identity so Supabase sends its confirmation email", async () => {
    const calls = stubFetch([{ status: 200, body: { id: "auth-user-2" } }]);

    await expect(
      supabaseCreateUser({
        email: "signup@example.test",
        password,
        emailConfirm: false,
      }),
    ).resolves.toEqual({ ok: true, userId: "auth-user-2" });

    expect(bodyOf(calls[0])).toMatchObject({ email_confirm: false });
  });

  it("reports an existing identity instead of throwing", async () => {
    stubFetch([
      {
        status: 422,
        body: {
          code: 422,
          error_code: "email_exists",
          msg: "User already registered",
        },
      },
    ]);
    await expect(
      supabaseCreateUser({ email: "taken@example.test", password }),
    ).resolves.toEqual({ ok: false, error: "email_exists" });
  });

  it("treats a network failure as unavailable", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("connect ETIMEDOUT");
      }),
    );
    await expect(
      supabaseCreateUser({ email: "down@example.test", password }),
    ).resolves.toEqual({ ok: false, error: "unavailable" });
  });

  it("sets a password through the admin endpoint", async () => {
    const calls = stubFetch([{ status: 200, body: { id: "auth-user-1" } }]);
    await expect(
      supabaseSetPassword("auth-user-1", "New-password-123"),
    ).resolves.toBe(true);
    expect(calls[0].url).toBe(
      "https://project.supabase.co/auth/v1/admin/users/auth-user-1",
    );
    expect(calls[0].init.method).toBe("PUT");
    expect(bodyOf(calls[0])).toEqual({ password: "New-password-123" });
  });

  it("deletes an identity and tolerates an already-deleted one", async () => {
    const calls = stubFetch([
      { status: 200, body: {} },
      { status: 404, body: {} },
    ]);
    await expect(supabaseDeleteUser("auth-user-1")).resolves.toBe(true);
    await expect(supabaseDeleteUser("auth-user-1")).resolves.toBe(true);
    expect(calls[0].init.method).toBe("DELETE");
  });

  it("asks Supabase to resend the signup confirmation email", async () => {
    const calls = stubFetch([{ status: 200, body: {} }]);

    await expect(
      supabaseResendConfirmation("signup@example.test"),
    ).resolves.toBe(true);

    expect(calls[0].url).toBe("https://project.supabase.co/auth/v1/resend");
    expect(calls[0].init.method).toBe("POST");
    expect(headersOf(calls[0]).apikey).toBe("anon-key");
    expect(bodyOf(calls[0])).toEqual({
      type: "signup",
      email: "signup@example.test",
    });
  });

  it("reports false when Supabase rejects the resend", async () => {
    stubFetch([{ status: 422, body: { msg: "unprocessable" } }]);
    await expect(
      supabaseResendConfirmation("signup@example.test"),
    ).resolves.toBe(false);
  });

  it("finds an existing identity by e-mail across pages", async () => {
    // A full first page without the address, then the match on page two.
    const firstPage = Array.from({ length: 200 }, (_, index) => ({
      id: `user-${index}`,
      email: `other-${index}@example.test`,
    }));
    stubFetch([
      { status: 200, body: { users: firstPage } },
      {
        status: 200,
        body: { users: [{ id: "found", email: "Legacy@Example.test" }] },
      },
    ]);
    await expect(
      supabaseFindUserIdByEmail("legacy@example.test"),
    ).resolves.toBe("found");
  });

  describe("supabase password grant", () => {
    it("verifies the password and returns the identity id", async () => {
      const calls = stubFetch([
        {
          status: 200,
          body: { user: { id: "auth-user-1" }, access_token: "t" },
        },
      ]);
      await expect(
        supabasePasswordGrant({ email: "employer@example.test", password }),
      ).resolves.toEqual({ ok: true, userId: "auth-user-1" });
      expect(calls[0].url).toBe(
        "https://project.supabase.co/auth/v1/token?grant_type=password",
      );
      // The anon key is preferred so sign-in does not carry the service role.
      expect(headersOf(calls[0]).apikey).toBe("anon-key");
      expect(bodyOf(calls[0])).toMatchObject({
        email: "employer@example.test",
        password,
      });
    });

    it("falls back to the service key when no anon key is configured", async () => {
      configureSupabase({ SUPABASE_ANON_KEY: undefined });
      const calls = stubFetch([
        { status: 400, body: { error: "invalid_grant" } },
      ]);
      await expect(
        supabasePasswordGrant({ email: "employer@example.test", password }),
      ).resolves.toEqual({ ok: false, error: "invalid_credentials" });
      expect(headersOf(calls[0]).apikey).toBe("service-role-key");
    });

    it("maps a wrong password to invalid credentials", async () => {
      stubFetch([
        {
          status: 400,
          body: {
            error: "invalid_grant",
            error_description: "Invalid login credentials",
          },
        },
      ]);
      await expect(
        supabasePasswordGrant({
          email: "employer@example.test",
          password: "nope",
        }),
      ).resolves.toEqual({ ok: false, error: "invalid_credentials" });
    });

    it("names a disabled Email provider instead of a bad password", async () => {
      // Real GoTrue response for a project with Authentication > Providers >
      // Email switched off; the app must not report this as a wrong password.
      stubFetch([
        {
          status: 422,
          body: {
            code: 422,
            error_code: "email_provider_disabled",
            msg: "Email logins are disabled",
          },
        },
      ]);
      await expect(
        supabasePasswordGrant({ email: "employer@example.test", password }),
      ).resolves.toEqual({ ok: false, error: "email_provider_disabled" });
    });
  });

  async function createUser(
    overrides: Partial<{
      passwordHash: string | null;
      supabaseUserId: string | null;
    }> = {},
  ) {
    return prisma.user.create({
      data: {
        email: `user-${Math.random().toString(36).slice(2)}@example.test`,
        name: "Linked User",
        emailVerified: new Date(),
        passwordHash: await hash(password, 12),
        ...overrides,
      },
    });
  }

  describe("verifyAccountPassword", () => {
    it("accepts the password Supabase returns for the linked identity", async () => {
      const user = await createUser({ supabaseUserId: "auth-user-1" });
      stubFetch([{ status: 200, body: { user: { id: "auth-user-1" } } }]);
      await expect(
        credentials.verifyAccountPassword(user, password),
      ).resolves.toBe(true);
    });

    it("never falls back to the local hash once an identity is linked", async () => {
      // Correct bcrypt hash, but Supabase rejects the password: the local copy
      // must not become a second way in.
      const user = await createUser({ supabaseUserId: "auth-user-1" });
      stubFetch([{ status: 400, body: { error: "invalid_grant" } }]);
      await expect(
        credentials.verifyAccountPassword(user, password),
      ).resolves.toBe(false);
    });

    it("rejects a grant for a different identity", async () => {
      const user = await createUser({ supabaseUserId: "auth-user-1" });
      stubFetch([{ status: 200, body: { user: { id: "someone-else" } } }]);
      await expect(
        credentials.verifyAccountPassword(user, password),
      ).resolves.toBe(false);
    });

    it("links a legacy bcrypt account after a correct password", async () => {
      const user = await createUser();
      stubFetch([
        // No identity yet: the first grant fails, then the account is created
        // and confirmed with a second grant.
        { status: 400, body: { error: "invalid_grant" } },
        { status: 200, body: { id: "auth-new" } },
        { status: 200, body: { user: { id: "auth-new" } } },
      ]);

      await expect(
        credentials.verifyAccountPassword(user, password),
      ).resolves.toBe(true);

      const stored = await prisma.user.findUnique({ where: { id: user.id } });
      expect(stored?.supabaseUserId).toBe("auth-new");
    });

    it("does not link an account whose identity rejects the password", async () => {
      // Real case: the project has Authentication > Providers > Email disabled,
      // so the identity exists but can never sign in. Linking it would lock the
      // owner out on the next sign-in, so the account must stay on bcrypt.
      const user = await createUser();
      const calls = stubFetch([
        {
          status: 422,
          body: { error_code: "email_provider_disabled" },
        },
        { status: 200, body: { id: "auth-unusable" } },
        {
          status: 422,
          body: { error_code: "email_provider_disabled" },
        },
        { status: 200, body: {} },
      ]);

      await expect(
        credentials.verifyAccountPassword(user, password),
      ).resolves.toBe(true);

      const stored = await prisma.user.findUnique({ where: { id: user.id } });
      expect(stored?.supabaseUserId).toBeNull();
      expect(calls.map((call) => call.init.method)).toEqual([
        "POST",
        "POST",
        "POST",
        "DELETE",
      ]);
    });

    it("rejects a legacy account with the wrong password without calling Supabase", async () => {
      const user = await createUser();
      const calls = stubFetch([]);
      await expect(
        credentials.verifyAccountPassword(user, "wrong-password"),
      ).resolves.toBe(false);
      expect(calls).toHaveLength(0);
    });

    it("uses bcrypt alone when Supabase Auth is switched off", async () => {
      configureSupabase({ SUPABASE_AUTH_DISABLED: "true" });
      const user = await createUser();
      const calls = stubFetch([]);
      await expect(
        credentials.verifyAccountPassword(user, password),
      ).resolves.toBe(true);
      await expect(
        credentials.verifyAccountPassword(user, "wrong-password"),
      ).resolves.toBe(false);
      expect(calls).toHaveLength(0);
    });
  });

  describe("applyNewPassword", () => {
    it("writes the new password to the linked identity", async () => {
      const user = await createUser({ supabaseUserId: "auth-user-1" });
      const calls = stubFetch([{ status: 200, body: {} }]);
      await expect(
        credentials.applyNewPassword(user, "New-password-123"),
      ).resolves.toBe(true);
      expect(calls[0].url).toBe(
        "https://project.supabase.co/auth/v1/admin/users/auth-user-1",
      );
      expect(bodyOf(calls[0])).toEqual({ password: "New-password-123" });
    });

    it("links a legacy identity that already exists in the project", async () => {
      const user = await createUser();
      const calls = stubFetch([
        // 1. no identity accepts the password yet
        { status: 400, body: { error: "invalid_grant" } },
        // 2. creating it reports that the address is taken
        { status: 422, body: { error_code: "email_exists" } },
        // 3. the existing identity is found by e-mail …
        {
          status: 200,
          body: { users: [{ id: "auth-legacy", email: user.email }] },
        },
        // 4. … given the password …
        { status: 200, body: { id: "auth-legacy" } },
        // 5. … and confirmed with a grant
        { status: 200, body: { user: { id: "auth-legacy" } } },
      ]);
      const result = await credentials.applyNewPassword(
        user,
        "New-password-123",
      );

      expect(calls.map((call) => `${call.init.method} ${call.url}`)).toEqual([
        "POST https://project.supabase.co/auth/v1/token?grant_type=password",
        "POST https://project.supabase.co/auth/v1/admin/users",
        "GET https://project.supabase.co/auth/v1/admin/users?page=1&per_page=200",
        "PUT https://project.supabase.co/auth/v1/admin/users/auth-legacy",
        "POST https://project.supabase.co/auth/v1/token?grant_type=password",
      ]);
      expect(result).toBe(true);
      const stored = await prisma.user.findUnique({ where: { id: user.id } });
      expect(stored?.supabaseUserId).toBe("auth-legacy");
    });

    it("fails closed when Supabase cannot store the password", async () => {
      const user = await createUser({ supabaseUserId: "auth-user-1" });
      stubFetch([{ status: 500, body: { message: "upstream error" } }]);
      await expect(
        credentials.applyNewPassword(user, "New-password-123"),
      ).resolves.toBe(false);
    });
  });
});

/**
 * Google sign-in is brokered by Supabase: the app builds the `/authorize` URL,
 * proves the callback code with PKCE, and re-checks the token before Auth.js
 * issues a session. `fetch` is stubbed throughout, as above.
 */
describe("supabase oauth", () => {
  const redirectTo = "https://findmaids.test/api/auth/supabase/callback";

  it("derives an S256 challenge from the PKCE verifier", async () => {
    const { verifier, challenge } = await createPkcePair();
    expect(verifier).toMatch(/^[\w-]{43,128}$/);
    const digest = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(verifier),
    );
    const expected = btoa(String.fromCharCode(...new Uint8Array(digest)))
      .replaceAll("+", "-")
      .replaceAll("/", "_")
      .replace(/=+$/, "");
    expect(challenge).toBe(expected);
  });

  it("builds the Supabase authorize URL for Google", () => {
    const url = new URL(
      supabaseAuthorizeUrl({
        provider: "google",
        redirectTo,
        codeChallenge: "challenge-1",
      }) ?? "",
    );
    expect(`${url.origin}${url.pathname}`).toBe(
      "https://project.supabase.co/auth/v1/authorize",
    );
    expect(url.searchParams.get("provider")).toBe("google");
    expect(url.searchParams.get("redirect_to")).toBe(redirectTo);
    expect(url.searchParams.get("code_challenge")).toBe("challenge-1");
    expect(url.searchParams.get("code_challenge_method")).toBe("s256");
  });

  it("has no authorize URL when the project is switched off", () => {
    configureSupabase({ SUPABASE_AUTH_DISABLED: "true" });
    expect(
      supabaseAuthorizeUrl({
        provider: "google",
        redirectTo,
        codeChallenge: "challenge-1",
      }),
    ).toBeNull();
  });

  it("exchanges the callback code with the PKCE verifier", async () => {
    const calls = stubFetch([
      {
        status: 200,
        body: {
          access_token: "access-token-1",
          refresh_token: "refresh-token-1",
          user: {
            id: "auth-user-1",
            email: "Employer@Example.test",
            email_confirmed_at: "2026-01-01T00:00:00Z",
            user_metadata: {
              name: "Employer",
              avatar_url: "https://img.example.test/a.png",
            },
          },
        },
      },
    ]);

    await expect(
      supabaseExchangeCode({ code: "code-1", codeVerifier: "verifier-1" }),
    ).resolves.toEqual({
      ok: true,
      accessToken: "access-token-1",
      identity: {
        id: "auth-user-1",
        email: "employer@example.test",
        name: "Employer",
        image: "https://img.example.test/a.png",
        emailConfirmed: true,
      },
    });

    expect(calls[0].url).toBe(
      "https://project.supabase.co/auth/v1/token?grant_type=pkce",
    );
    expect(calls[0].init.method).toBe("POST");
    expect(headersOf(calls[0]).apikey).toBe("anon-key");
    expect(bodyOf(calls[0])).toEqual({
      auth_code: "code-1",
      code_verifier: "verifier-1",
    });
  });

  it("names a Google provider that is switched off in the dashboard", async () => {
    stubFetch([
      {
        status: 400,
        body: {
          code: 400,
          error_code: "validation_failed",
          msg: "Unsupported provider: provider is not enabled",
        },
      },
    ]);
    await expect(
      supabaseExchangeCode({ code: "code-1", codeVerifier: "verifier-1" }),
    ).resolves.toEqual({ ok: false, error: "provider_disabled" });
  });

  it("rejects an expired or reused code", async () => {
    stubFetch([
      {
        status: 401,
        body: {
          error: "invalid_grant",
          error_description: "invalid flow state",
        },
      },
    ]);
    await expect(
      supabaseExchangeCode({ code: "code-1", codeVerifier: "verifier-1" }),
    ).resolves.toEqual({ ok: false, error: "invalid_credentials" });
  });

  it("confirms the identity behind an access token with GoTrue", async () => {
    const calls = stubFetch([
      {
        status: 200,
        body: {
          id: "auth-user-1",
          email: "employer@example.test",
          email_confirmed_at: "2026-01-01T00:00:00Z",
          user_metadata: { full_name: "Employer" },
        },
      },
    ]);

    await expect(supabaseGetIdentity("access-token-1")).resolves.toEqual({
      ok: true,
      accessToken: "access-token-1",
      identity: {
        id: "auth-user-1",
        email: "employer@example.test",
        name: "Employer",
        image: null,
        emailConfirmed: true,
      },
    });

    expect(calls[0].url).toBe("https://project.supabase.co/auth/v1/user");
    expect(headersOf(calls[0]).apikey).toBe("anon-key");
    // The caller's token decides which identity is returned, not the project key.
    expect(headersOf(calls[0]).Authorization).toBe("Bearer access-token-1");
  });

  it("does not accept a revoked access token", async () => {
    stubFetch([{ status: 403, body: { message: "invalid JWT" } }]);
    await expect(supabaseGetIdentity("revoked-token")).resolves.toEqual({
      ok: false,
      error: "invalid_credentials",
    });
  });
});

describe("resolveSupabaseOAuthAccount", () => {
  const identity = {
    id: "supabase-user-1",
    email: "Google.User@Example.test",
    name: "Google User",
    image: "https://img.example.test/a.png",
    emailConfirmed: true,
  };

  it("creates a VISITOR profile on the first Google sign-in", async () => {
    const account = await oauthAccounts.resolveSupabaseOAuthAccount(identity);

    expect(account).toMatchObject({
      email: "google.user@example.test",
      name: "Google User",
      role: "VISITOR",
      disabled: false,
    });
    const stored = await prisma.user.findUnique({
      where: { email: "google.user@example.test" },
    });
    expect(stored?.supabaseUserId).toBe("supabase-user-1");
    expect(stored?.emailVerified).toBeInstanceOf(Date);
    // Supabase owns the credential, so no local hash is stored.
    expect(stored?.passwordHash ?? null).toBeNull();
  });

  it("links an existing password account without changing its role", async () => {
    const existing = await prisma.user.create({
      data: {
        email: "google.user@example.test",
        name: "Agency Owner",
        role: "AGENCY",
      },
    });

    const account = await oauthAccounts.resolveSupabaseOAuthAccount(identity);

    expect(account).toMatchObject({
      id: existing.id,
      role: "AGENCY",
      name: "Agency Owner",
    });
    const stored = await prisma.user.findUnique({ where: { id: existing.id } });
    expect(stored?.supabaseUserId).toBe("supabase-user-1");
    // Google proved the address, so the account no longer waits for its link.
    expect(stored?.emailVerified).toBeInstanceOf(Date);
  });

  it("refuses to replace a different Supabase identity", async () => {
    await prisma.user.create({
      data: {
        email: "google.user@example.test",
        supabaseUserId: "someone-else",
      },
    });

    await expect(
      oauthAccounts.resolveSupabaseOAuthAccount(identity),
    ).resolves.toBeNull();
  });

  it("leaves an unconfirmed identity unverified", async () => {
    const account = await oauthAccounts.resolveSupabaseOAuthAccount({
      ...identity,
      emailConfirmed: false,
    });

    expect(account).not.toBeNull();
    const stored = await prisma.user.findUnique({
      where: { email: "google.user@example.test" },
    });
    expect(stored?.emailVerified).toBeNull();
  });

  it("keeps the username, password hash and agency of a linked account", async () => {
    const owner = await prisma.user.create({
      data: {
        email: "google.user@example.test",
        name: "Agency Owner",
        role: "AGENCY",
        username: "attheagency",
        passwordHash: await hash(password, 12),
      },
    });
    const agency = await prisma.agency.create({
      data: {
        ownerId: owner.id,
        name: "The Agency",
        slug: "the-agency-oauth",
        description: "Agency description",
        address: "1 Test Street",
        city: "Singapore",
        province: "Singapore",
        phone: "+65 6000 0000",
        email: "hello@example.test",
        services: ["Transfer maid"],
        nationalitiesServed: ["Filipino"],
        languages: ["English"],
      },
    });

    const account = await oauthAccounts.resolveSupabaseOAuthAccount(identity);

    expect(account).toMatchObject({
      id: owner.id,
      role: "AGENCY",
      name: "Agency Owner",
    });
    const stored = await prisma.user.findUnique({ where: { id: owner.id } });
    expect(stored?.username).toBe("attheagency");
    expect(stored?.passwordHash).toBe(owner.passwordHash);
    // Linking links the existing profile; it must not detach the agency.
    const linked = await prisma.agency.findUnique({ where: { id: agency.id } });
    expect(linked?.ownerId).toBe(owner.id);
  });
});

describe("supabase api key selection", () => {
  it("uses the publishable key without sending it as a bearer token", async () => {
    configureSupabase({
      SUPABASE_ANON_KEY: undefined,
      SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
    });
    const calls = stubFetch([
      { status: 200, body: { user: { id: "auth-user-1" } } },
    ]);

    await expect(
      supabasePasswordGrant({ email: "employer@example.test", password }),
    ).resolves.toEqual({ ok: true, userId: "auth-user-1" });

    expect(headersOf(calls[0]).apikey).toBe("sb_publishable_test");
    // A publishable key is not a session token; GoTrue rejects it as a bearer.
    expect(headersOf(calls[0]).Authorization).toBeUndefined();
  });

  it("prefers the public key over the service-role key for sign-in", async () => {
    const calls = stubFetch([
      { status: 200, body: { user: { id: "auth-user-1" } } },
    ]);

    await supabasePasswordGrant({ email: "employer@example.test", password });

    expect(headersOf(calls[0]).apikey).toBe("anon-key");
    expect(headersOf(calls[0]).Authorization).toBe("Bearer anon-key");
  });

  it("keeps the Admin API on the service-role key", async () => {
    const calls = stubFetch([{ status: 200, body: { id: "auth-user-1" } }]);

    await supabaseCreateUser({ email: "employer@example.test", password });

    expect(headersOf(calls[0]).apikey).toBe("service-role-key");
  });

  it("still signs in when only the service-role key is configured", async () => {
    // Non-breaking fallback for a deployment that has not added the public key
    // yet; it logs once so the operator can fix the configuration.
    configureSupabase({ SUPABASE_ANON_KEY: undefined });
    const calls = stubFetch([
      { status: 200, body: { user: { id: "auth-user-1" } } },
    ]);

    await expect(
      supabasePasswordGrant({ email: "employer@example.test", password }),
    ).resolves.toEqual({ ok: true, userId: "auth-user-1" });

    expect(headersOf(calls[0]).apikey).toBe("service-role-key");
  });
});

describe("supabase oauth callback url", () => {
  const keys = ["NEXT_PUBLIC_SITE_URL", "NEXTAUTH_URL", "AUTH_URL"] as const;
  const saved = Object.fromEntries(
    keys.map((key) => [key, process.env[key]]),
  ) as Record<(typeof keys)[number], string | undefined>;
  const request = new Request(
    "https://staging.findmaids.test/api/auth/supabase/google",
  );

  afterEach(() => {
    for (const key of keys) {
      const value = saved[key];
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  it("uses the runtime site URL instead of the request origin", () => {
    for (const key of keys) delete process.env[key];
    process.env.NEXT_PUBLIC_SITE_URL = "https://findmaids.test";
    expect(supabaseOAuthCallbackUrl(request)).toBe(
      "https://findmaids.test/api/auth/supabase/callback",
    );
  });

  it("falls back to the request origin when nothing is configured", () => {
    for (const key of keys) delete process.env[key];
    expect(supabaseOAuthCallbackUrl(request)).toBe(
      "https://staging.findmaids.test/api/auth/supabase/callback",
    );
  });

  it("ignores a malformed configured value", () => {
    for (const key of keys) delete process.env[key];
    process.env.NEXT_PUBLIC_SITE_URL = "not-a-url";
    expect(supabaseOAuthCallbackUrl(request)).toBe(
      "https://staging.findmaids.test/api/auth/supabase/callback",
    );
  });
});
