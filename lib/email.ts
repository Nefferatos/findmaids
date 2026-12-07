import { Resend } from "resend";
import { logger } from "@/lib/logger";

/**
 * True when outbound e-mail may actually be attempted.
 *
 * `EMAIL_DELIVERY_DISABLED` is a local/display/test switch only. A production
 * Worker must never suppress verification or password-reset mail, so the flag
 * is ignored there. A lingering `EMAIL_DELIVERY_DISABLED=true` secret (set
 * while deploying from a development machine) otherwise stops every new account
 * from being verified, which in turn blocks sign-in (`auth.ts` requires
 * `User.emailVerified`).
 */
export function emailDeliveryEnabled(): boolean {
  // `APP_ENV` (not `NODE_ENV`) is the production marker: the CI build and the
  // unit-test process both inherit `NODE_ENV=production`, yet must still be able
  // to suppress mail. Production ships with `APP_ENV=production` (wrangler
  // vars / deploy.yml), matching the `APP_ENV === "production"` guard in the
  // registration route.
  return (
    process.env.APP_ENV === "production" ||
    process.env.EMAIL_DELIVERY_DISABLED?.trim().toLowerCase() !== "true"
  );
}

export function emailDeliveryConfigured() {
  return emailDeliveryEnabled() && Boolean(process.env.RESEND_API_KEY?.trim());
}

export async function sendEmail(to: string, subject: string, text: string) {
  if (!emailDeliveryEnabled()) {
    logger.info(
      { delivery: "disabled" },
      "Email suppressed by test configuration",
    );
    return;
  }
  const key = process.env.RESEND_API_KEY?.trim();
  if (!key) {
    logger.info(
      {
        delivery: "disabled",
      },
      "Email suppressed because provider is not configured",
    );
    return;
  }
  const resend = new Resend(key);
  const { error } = await resend.emails.send({
    from: process.env.EMAIL_FROM ?? "FindMaids <onboarding@resend.dev>",
    to,
    subject,
    text,
  });
  if (error) {
    logger.error(
      { errorType: error.name },
      "Email provider rejected an outgoing message",
    );
    throw new Error("Email delivery failed.");
  }
}
