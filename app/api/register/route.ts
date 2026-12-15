import { randomBytes, createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";
import { localPasswordHash } from "@/lib/credentials";
import {
  supabaseAuthEnabled,
  supabaseCreateUser,
  supabaseDeleteUser,
  supabaseResendConfirmation,
} from "@/lib/supabase-auth";
import { checkRateLimit } from "@/lib/rate-limit";
import { clientIp } from "@/lib/security/client-ip";
import { sendEmail } from "@/lib/email";
import { siteUrl } from "@/lib/site-url";

const schema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(254),
  password: z.string().min(10).max(128),
  accountType: z.enum(["employer", "agency"]),
});

export async function POST(request: Request) {
  const ip = clientIp(request);
  const rate = await checkRateLimit(`register:${ip}`, 5, 3600);
  if (!rate.allowed)
    return NextResponse.json(
      { error: "Too many attempts. Try again later." },
      { status: 429 },
    );

  const body = await request.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success)
    return NextResponse.json(
      { error: "Check the fields and try again." },
      { status: 400 },
    );

  const email = parsed.data.email.toLowerCase();
  const neutralMessage =
    "If the address is eligible, verification instructions will be sent.";
  let existing: { id: string } | null = null;
  try {
    existing = await prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });
  } catch (error) {
    logger.error(
      { errorType: error instanceof Error ? error.name : "unknown" },
      "Registration email lookup failed",
    );
    return NextResponse.json(
      { error: "Registration is temporarily unavailable. Please try again shortly." },
      { status: 503 },
    );
  }
  if (existing) {
    return NextResponse.json({ message: neutralMessage }, { status: 201 });
  }

  // Supabase Auth owns the credential. New accounts are created unconfirmed so
  // the password grant stays gated until the address is confirmed; the signup
  // confirmation email is triggered below through Supabase's own `/resend`
  // endpoint (the Admin API stores credentials but never sends mail itself).
  // The profile row is created now so a later failure cannot leave a
  // half-finished account.
  const supabaseConfigured = supabaseAuthEnabled();
  let supabaseUserId: string | null = null;
  if (supabaseConfigured) {
    const identity = await supabaseCreateUser({
      email,
      password: parsed.data.password,
      name: parsed.data.name,
      accountType: parsed.data.accountType,
      emailConfirm: false,
    });
    if (!identity.ok) {
      // Identical answer to the existing-profile branch: registration must not
      // reveal which e-mail addresses already have an account.
      if (identity.error === "email_exists")
        return NextResponse.json({ message: neutralMessage }, { status: 201 });
      return NextResponse.json(
        {
          error:
            "Account creation is temporarily unavailable. Please try again shortly.",
        },
        { status: 503 },
      );
    }
    supabaseUserId = identity.userId;
  }

  let user;
  try {
    user = await prisma.user.create({
      data: {
        name: parsed.data.name,
        email,
        // Supabase stores the credential; the local bcrypt hash is only the
        // fallback for deployments without Supabase Auth.
        passwordHash: supabaseConfigured
          ? null
          : await localPasswordHash(parsed.data.password),
        supabaseUserId,
        role: parsed.data.accountType === "agency" ? "AGENCY" : "VISITOR",
      },
    });
    if (parsed.data.accountType === "agency") {
      await prisma.agencyOnboardingDraft.create({
        data: { userId: user.id, currentStep: 1, data: {} },
      });
    }
  } catch (error) {
    // Roll the identity back so it cannot block a retry with the same address.
    if (supabaseUserId) await supabaseDeleteUser(supabaseUserId);
    logger.error(
      { errorType: error instanceof Error ? error.name : "unknown" },
      "Registration profile creation failed",
    );
    return NextResponse.json(
      {
        error:
          "Registration is temporarily unavailable. Please try again shortly.",
      },
      { status: 503 },
    );
  }
  if (supabaseConfigured) {
    // Supabase's Admin API stores the credential but never emails, so ask
    // Supabase to send its own signup confirmation through `/resend`. That keeps
    // Supabase as the single owner of the authentication flow (including mail),
    // and the password grant stays gated until the user clicks that link.
    if (!(await supabaseResendConfirmation(email))) {
      // Roll the identity and profile back so a retry with the same address is
      // not blocked by the half-finished account.
      await prisma.$transaction([
        prisma.agencyOnboardingDraft.deleteMany({ where: { userId: user.id } }),
        prisma.user.delete({ where: { id: user.id } }),
      ]);
      if (supabaseUserId) await supabaseDeleteUser(supabaseUserId);
      logger.error(
        { reason: "supabase_resend_failed" },
        "Unable to trigger the Supabase confirmation email",
      );
      return NextResponse.json(
        {
          error:
            "We could not send the verification email. Please try again later.",
        },
        { status: 503 },
      );
    }
    return NextResponse.json(
      { message: "Account created. Check your email to confirm it." },
      { status: 201 },
    );
  }
  const rawToken = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(rawToken).digest("hex");
  await prisma.emailVerificationToken.create({
    data: {
      userId: user.id,
      tokenHash,
      expiresAt: new Date(Date.now() + 1000 * 60 * 60 * 24),
    },
  });
  try {
    // A blank NEXTAUTH_URL must not throw here; siteUrl() validates the base.
    const verifyUrl = siteUrl(`/api/verify-email?token=${rawToken}`);
    await sendEmail(
      email,
      "Verify your FindMaids account",
      `Confirm your email within 24 hours: ${verifyUrl}`,
    );
  } catch (error) {
    await prisma.$transaction([
      prisma.emailVerificationToken.deleteMany({ where: { userId: user.id } }),
      prisma.agencyOnboardingDraft.deleteMany({ where: { userId: user.id } }),
      prisma.user.delete({ where: { id: user.id } }),
    ]);
    if (supabaseUserId) await supabaseDeleteUser(supabaseUserId);
    logger.error(
      { errorType: error instanceof Error ? error.name : "unknown" },
      "Unable to deliver registration verification email",
    );
    return NextResponse.json(
      {
        error:
          "We could not send the verification email. Please try again later.",
      },
      { status: 503 },
    );
  }
  return NextResponse.json(
    { message: "Account created. Check your email to verify it." },
    { status: 201 },
  );
}
