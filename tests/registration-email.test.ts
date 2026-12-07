import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@/lib/generated/prisma/client";

process.env.PRISMA_MOCK = "true";
delete process.env.PRISMA_MOCK_FILE;

const supabaseKeys = [
  "SUPABASE_URL",
  "SUPABASE_ANON_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
  "SUPABASE_AUTH_DISABLED",
] as const;
const saved = Object.fromEntries(
  supabaseKeys.map((key) => [key, process.env[key]]),
) as Record<(typeof supabaseKeys)[number], string | undefined>;

const password = "Valid-test-password-821!";
let prisma: PrismaClient;

beforeAll(async () => {
  ({ prisma } = await import("@/lib/prisma"));
});

afterEach(() => {
  vi.unstubAllGlobals();
  for (const key of supabaseKeys) {
    const value = saved[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

describe("registration with Supabase Auth", () => {
  it("creates an unconfirmed identity, links the profile, and skips Resend", async () => {
    process.env.SUPABASE_URL = "https://project.supabase.co";
    process.env.SUPABASE_ANON_KEY = "anon-key";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-key";
    delete process.env.SUPABASE_AUTH_DISABLED;

    const calls: Array<{ url: string; body: Record<string, unknown> }> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        calls.push({
          url: String(url),
          body: JSON.parse(String(init?.body ?? "{}")),
        });
        return new Response(JSON.stringify({ id: "auth-signup-1" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }),
    );

    const { POST } = await import("@/app/api/register/route");
    const response = await POST(
      new Request("https://findmaids.test/api/register", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": "203.0.113.60",
        },
        body: JSON.stringify({
          name: "Signup Employer",
          email: "signup@example.test",
          password,
          accountType: "employer",
        }),
      }),
    );

    expect(response.status).toBe(201);
    await expect(response.json()).resolves.toMatchObject({
      message: expect.stringContaining("confirm"),
    });

    // Supabase sends its own confirmation email, so the identity is unconfirmed.
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe("https://project.supabase.co/auth/v1/admin/users");
    expect(calls[0].body).toMatchObject({ email_confirm: false });

    const account = await prisma.user.findUnique({
      where: { email: "signup@example.test" },
    });
    expect(account?.supabaseUserId).toBe("auth-signup-1");
    // Supabase owns the credential: no local bcrypt hash is stored.
    expect(account?.passwordHash ?? null).toBeNull();
    // Confirmation is pending until Supabase verifies the address.
    expect(account?.emailVerified ?? null).toBeNull();
    // No app-owned verification token is minted.
    expect(await prisma.emailVerificationToken.count()).toBe(0);
  });
});
