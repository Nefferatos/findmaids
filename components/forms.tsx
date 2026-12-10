"use client";

import { useState } from "react";
import Link from "next/link";
import { signIn } from "next-auth/react";
import { resolvePostLoginPath } from "@/lib/auth-client";
import { safeInternalPath } from "@/lib/security/safe-redirect";
import { useRouter, useSearchParams } from "next/navigation";
import { Turnstile } from "@marsidev/react-turnstile";
import { getFirstTouch } from "@/lib/attribution-client";

type FormState = { message: string; error: boolean };

function Status({ state }: { state: FormState }) {
  return state.message ? (
    <p
      role="status"
      aria-live="polite"
      className={state.error ? "text-sm text-red-700" : "text-primary text-sm"}
    >
      {state.message}
    </p>
  ) : null;
}

const inputClass =
  "mt-1 block min-h-11 w-full rounded-md border bg-white px-3 py-2 text-base";

/**
 * Google is hosted by Supabase (Authentication > Providers > Google), so the
 * button is a full-page link into `/api/auth/supabase/google`. The flag is a
 * build-time `NEXT_PUBLIC_*` value because this is a client component.
 */
const googleAuthEnabled =
  process.env.NEXT_PUBLIC_GOOGLE_AUTH_ENABLED === "true";

/** `?error=` values produced by the auth routes and the middleware. */
const loginErrorMessages: Record<string, string> = {
  account_disabled: "This account has been disabled. Contact support for help.",
  mfa_required:
    "Administrators with two-factor authentication must use the password form and its authenticator code.",
  oauth_failed: "Google sign-in did not complete. Please try again.",
  oauth_unavailable:
    "Google sign-in is not available right now. Use your email and password.",
};

function googleHref(callbackUrl: string) {
  return callbackUrl
    ? `/api/auth/supabase/google?next=${encodeURIComponent(callbackUrl)}`
    : "/api/auth/supabase/google";
}

export function LoginForm({
  accountType = "employer",
}: {
  accountType?: "employer" | "agency";
}) {
  const router = useRouter();
  const search = useSearchParams();
  const errorCode = search.get("error") ?? "";
  const [state, setState] = useState<FormState>(() => ({
    message: loginErrorMessages[errorCode] ?? "",
    error: Boolean(errorCode),
  }));
  // Only same-site paths are accepted, so `?callbackUrl=https://evil.example` cannot
  // turn a successful login into an open redirect.
  const requestedCallback = safeInternalPath(search.get("callbackUrl"), "");
  const accountLabel = accountType === "agency" ? "agency" : "employer";

  async function submit(formData: FormData) {
    setState({ message: "", error: false });
    const result = await signIn("credentials", {
      email: formData.get("email"),
      password: formData.get("password"),
      totp: formData.get("totp") ?? "",
      redirect: false,
      redirectTo: requestedCallback || "/",
    });
    if (result?.error) {
      setState({
        message:
          "Email or password is incorrect, or your email is not verified.",
        error: true,
      });
      return;
    }
    // Without an explicit callbackUrl each role continues to its own area.
    router.push(await resolvePostLoginPath(requestedCallback));
  }

  return (
    <form action={submit} className="space-y-4">
      <label className="block text-sm font-semibold">
        {accountType === "agency"
          ? "Agency email or username"
          : "Employer email or username"}
        <input
          className={inputClass}
          name="email"
          type="text"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          required
          maxLength={254}
        />
      </label>
      <label className="block text-sm font-semibold">
        Password
        <input
          className={inputClass}
          name="password"
          type="password"
          autoComplete="current-password"
          required
          maxLength={128}
        />
      </label>
      <Status state={state} />
      <button className="bg-primary min-h-11 w-full rounded-md px-4 font-bold text-white hover:brightness-90">
        Log in to {accountLabel} account
      </button>
      <p className="text-muted-foreground text-center text-xs">
        Agency accounts go to the agency dashboard. Employer accounts go to the
        employer centre.
      </p>
      {googleAuthEnabled && (
        <>
          {/* OAuth needs a real document navigation into the Supabase redirect. */}
          <a
            href={googleHref(requestedCallback)}
            className="hover:bg-muted flex min-h-11 w-full items-center justify-center rounded-md border bg-white px-4 font-semibold"
          >
            Continue with Google
          </a>
        </>
      )}
    </form>
  );
}

export function RegisterForm({
  initialAccountType = "employer",
  fixedAccountType = false,
  showGoogleSignup = true,
}: {
  initialAccountType?: "employer" | "agency";
  fixedAccountType?: boolean;
  showGoogleSignup?: boolean;
}) {
  const [state, setState] = useState<FormState>({ message: "", error: false });
  async function submit(formData: FormData) {
    setState({ message: "", error: false });
    try {
      const response = await fetch("/api/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.fromEntries(formData)),
      });
      let data: { message?: string; error?: string } = {};
      try {
        data = await response.json();
      } catch {
        // The server answered without JSON (for example an empty 500 from a
        // failed database connection); fall through to the generic message.
      }
      setState({
        message:
          data.message ??
          data.error ??
          (response.ok ? "" : "Something went wrong. Please try again."),
        error: !response.ok,
      });
    } catch {
      setState({
        message: "Unable to reach the server. Please try again.",
        error: true,
      });
    }
  }
  return (
    <form action={submit} className="space-y-4">
      {fixedAccountType && (
        <input type="hidden" name="accountType" value={initialAccountType} />
      )}
      <label className="block text-sm font-semibold">
        Full name
        <input
          className={inputClass}
          name="name"
          required
          minLength={2}
          maxLength={100}
          autoComplete="name"
        />
      </label>
      <label className="block text-sm font-semibold">
        Email
        <input
          className={inputClass}
          name="email"
          type="email"
          required
          maxLength={254}
          autoComplete="email"
        />
      </label>
      <label className="block text-sm font-semibold">
        Password
        <input
          className={inputClass}
          name="password"
          type="password"
          required
          minLength={10}
          maxLength={128}
          autoComplete="new-password"
        />
        <span className="text-muted-foreground mt-1 block text-xs font-normal">
          Use at least 10 characters.
        </span>
      </label>
      {!fixedAccountType && (
        <fieldset>
          <legend className="text-sm font-semibold">I am registering as</legend>
          <div className="mt-2 flex flex-wrap gap-5">
            <label className="flex min-h-10 items-center gap-2">
              <input
                type="radio"
                name="accountType"
                value="employer"
                defaultChecked={initialAccountType === "employer"}
              />
              Employer
            </label>
            <label className="flex min-h-10 items-center gap-2">
              <input
                type="radio"
                name="accountType"
                value="agency"
                defaultChecked={initialAccountType === "agency"}
              />
              Agency
            </label>
          </div>
        </fieldset>
      )}
      <Status state={state} />
      <button className="bg-primary min-h-11 w-full rounded-md px-4 font-bold text-white hover:brightness-90">
        Create account
      </button>
      {googleAuthEnabled && showGoogleSignup && (
        <div className="space-y-2">
          {/* OAuth needs a real document navigation into the Supabase redirect. */}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a
            href="/api/auth/supabase/google"
            className="hover:bg-muted flex min-h-11 w-full items-center justify-center rounded-md border bg-white px-4 font-semibold"
          >
            Sign up with Google
          </a>
          <p className="text-muted-foreground text-xs">
            Google sign-up creates an employer account. Maid agencies should
            register with an email address.
          </p>
        </div>
      )}
    </form>
  );
}

export function ForgotPasswordForm() {
  const [state, setState] = useState<FormState>({ message: "", error: false });
  async function submit(formData: FormData) {
    const response = await fetch("/api/forgot-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: formData.get("email") }),
    });
    const data = await response.json();
    setState({ message: data.message ?? data.error, error: !response.ok });
  }
  return (
    <form action={submit} className="space-y-4">
      <label className="block text-sm font-semibold">
        Email
        <input
          className={inputClass}
          name="email"
          type="email"
          autoComplete="email"
          required
          maxLength={254}
        />
      </label>
      <Status state={state} />
      <button className="bg-primary min-h-11 w-full rounded-md px-4 font-bold text-white">
        Send reset instructions
      </button>
    </form>
  );
}

export function ResetPasswordForm({ token }: { token: string }) {
  const router = useRouter();
  const [state, setState] = useState<FormState>({ message: "", error: false });
  async function submit(formData: FormData) {
    const response = await fetch("/api/reset-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, password: formData.get("password") }),
    });
    const data = await response.json();
    setState({ message: data.message ?? data.error, error: !response.ok });
    if (response.ok) router.push("/login");
  }
  return (
    <form action={submit} className="space-y-4">
      <label className="block text-sm font-semibold">
        New password
        <input
          className={inputClass}
          name="password"
          type="password"
          required
          minLength={10}
          maxLength={128}
          autoComplete="new-password"
        />
      </label>
      <Status state={state} />
      <button className="bg-primary min-h-11 w-full rounded-md px-4 font-bold text-white">
        Update password
      </button>
    </form>
  );
}

export function EnquiryForm({
  agencyId,
  agencyName,
  maidId,
}: {
  agencyId: string;
  agencyName: string;
  maidId?: string;
}) {
  const [state, setState] = useState<FormState>({ message: "", error: false });
  const [turnstileToken, setTurnstileToken] = useState("");
  async function submit(formData: FormData) {
    const response = await fetch("/api/enquiries", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...Object.fromEntries(formData),
        agencyId,
        ...(maidId ? { maidId } : {}),
        turnstileToken,
        acquisitionSource: getFirstTouch(),
      }),
    });
    const data = await response.json();
    setState({ message: data.message ?? data.error, error: !response.ok });
    if (response.ok)
      (
        document.getElementById("enquiry-form") as HTMLFormElement | null
      )?.reset();
  }
  return (
    <form
      id="enquiry-form"
      action={submit}
      className="space-y-4 rounded-md border bg-white p-5"
    >
      <h2 className="font-display text-2xl font-bold">Contact {agencyName}</h2>
      <label className="block text-sm font-semibold">
        Name
        <input
          className={inputClass}
          name="name"
          required
          minLength={2}
          maxLength={100}
        />
      </label>
      <label className="block text-sm font-semibold">
        Email
        <input
          className={inputClass}
          name="email"
          type="email"
          required
          maxLength={254}
        />
      </label>
      <label className="block text-sm font-semibold">
        Phone
        <input className={inputClass} name="phone" type="tel" maxLength={40} />
      </label>
      <label className="block text-sm font-semibold">
        Preferred start date
        <input className={inputClass} name="preferredStartDate" type="date" />
      </label>
      <label className="block text-sm font-semibold">
        Monthly budget (SGD)
        <input
          className={inputClass}
          name="budget"
          type="number"
          min="0"
          step="100"
        />
      </label>
      <label className="block text-sm font-semibold">
        Message
        <textarea
          className={`${inputClass} min-h-28`}
          name="message"
          required
          minLength={5}
          maxLength={4000}
        />
      </label>
      <label className="hidden" aria-hidden="true">
        Leave this field blank
        <input tabIndex={-1} autoComplete="off" name="website" />
      </label>
      <label className="flex items-start gap-3 text-sm leading-6">
        <input
          className="mt-1 size-4"
          type="checkbox"
          name="consentGiven"
          required
        />
        <span>
          I consent to FindMaids sharing these details with {agencyName} to
          respond to this enquiry. I understand I can contact FindMaids to
          request access or correction.{" "}
          <strong>
            Draft consent text; have it reviewed for applicable Singapore
            privacy requirements before launch.
          </strong>
        </span>
      </label>
      <Status state={state} />
      <button className="bg-primary min-h-11 w-full rounded-md px-4 font-bold text-white">
        Send enquiry
      </button>
      <p className="text-muted-foreground text-xs">
        Your details are used to process this enquiry. See our{" "}
        <Link className="underline" href="/privacy">
          Privacy Policy
        </Link>
        .
      </p>
      {process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY && (
        <Turnstile
          siteKey={process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY}
          onSuccess={setTurnstileToken}
          onExpire={() => setTurnstileToken("")}
        />
      )}
    </form>
  );
}

/**
 * "Contact all maid agencies" form used in the directory sidebar. It reuses the
 * existing enquiry endpoint with `allAgencies: true`, which routes the message
 * to every approved agency (see app/api/enquiries/route.ts).
 */
export function AllAgenciesEnquiryForm({
  defaultName = "",
  defaultEmail = "",
  compact = false,
}: {
  defaultName?: string;
  defaultEmail?: string;
  compact?: boolean;
}) {
  const [state, setState] = useState<FormState>({ message: "", error: false });
  const [turnstileToken, setTurnstileToken] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function submit(formData: FormData) {
    setSubmitting(true);
    setState({ message: "", error: false });
    try {
      const response = await fetch("/api/enquiries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...Object.fromEntries(formData),
          allAgencies: true,
          turnstileToken,
          acquisitionSource: getFirstTouch(),
        }),
      });
      const data = await response.json();
      setState({ message: data.message ?? data.error, error: !response.ok });
      if (response.ok)
        (
          document.getElementById(
            "all-agencies-enquiry-form",
          ) as HTMLFormElement | null
        )?.reset();
    } catch {
      setState({
        message: "Unable to send the enquiry right now. Please try again.",
        error: true,
      });
    } finally {
      setSubmitting(false);
    }
  }

  const fieldClass = compact
    ? "mt-1 block min-h-9 w-full rounded border bg-white px-2 py-1.5 text-sm"
    : inputClass;

  return (
    <form
      id="all-agencies-enquiry-form"
      action={submit}
      className="space-y-2.5"
    >
      <label className="block text-xs font-bold">
        Name
        <input
          className={fieldClass}
          name="name"
          required
          minLength={2}
          maxLength={100}
          defaultValue={defaultName}
          autoComplete="name"
        />
      </label>
      <label className="block text-xs font-bold">
        Email
        <input
          className={fieldClass}
          name="email"
          type="email"
          required
          maxLength={254}
          defaultValue={defaultEmail}
          autoComplete="email"
        />
      </label>
      <label className="block text-xs font-bold">
        Phone
        <input
          className={fieldClass}
          name="phone"
          type="tel"
          maxLength={40}
          autoComplete="tel"
        />
      </label>
      <label className="block text-xs font-bold">
        Requirements
        <textarea
          className={`${fieldClass} min-h-24`}
          name="message"
          required
          minLength={5}
          maxLength={4000}
          placeholder="Maid nationality, duties, start date, budget…"
        />
      </label>
      <label className="hidden" aria-hidden="true">
        Leave this field blank
        <input tabIndex={-1} autoComplete="off" name="website" />
      </label>
      <label className="flex items-start gap-2 text-xs leading-5">
        <input
          className="mt-0.5 size-4"
          type="checkbox"
          name="consentGiven"
          required
        />
        <span>
          I consent to FindMaids sharing these details with approved maid
          agencies so they can respond.
        </span>
      </label>
      <Status state={state} />
      <button
        type="submit"
        disabled={submitting}
        className="bg-primary flex min-h-10 w-full items-center justify-center rounded px-3 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-60"
      >
        {submitting ? "Sending…" : "Submit requirements"}
      </button>
      {process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY && (
        <Turnstile
          siteKey={process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY}
          onSuccess={setTurnstileToken}
          onExpire={() => setTurnstileToken("")}
        />
      )}
      <p className="text-muted-foreground text-[11px] leading-4">
        Your enquiry is sent to every approved agency. See our{" "}
        <Link className="underline" href="/privacy">
          Privacy Policy
        </Link>
        .
      </p>
    </form>
  );
}

export function ReviewForm({ agencyId }: { agencyId: string }) {
  const [state, setState] = useState<FormState>({ message: "", error: false });
  async function submit(formData: FormData) {
    const response = await fetch("/api/reviews", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...Object.fromEntries(formData), agencyId }),
    });
    const data = await response.json();
    setState({ message: data.message ?? data.error, error: !response.ok });
  }
  return (
    <form action={submit} className="space-y-3 rounded-md border bg-white p-5">
      <h3 className="font-display text-xl font-bold">Leave a review</h3>
      <label className="block text-sm font-semibold">
        Your name
        <input
          className={inputClass}
          name="authorName"
          required
          minLength={2}
          maxLength={100}
        />
      </label>
      <label className="block text-sm font-semibold">
        Email (optional)
        <input
          className={inputClass}
          name="reviewerEmail"
          type="email"
          maxLength={254}
          autoComplete="email"
        />
      </label>
      <label className="block text-sm font-semibold">
        Rating
        <select className={inputClass} name="rating" required defaultValue="5">
          <option value="5">5 - Excellent</option>
          <option value="4">4 - Good</option>
          <option value="3">3 - Average</option>
          <option value="2">2 - Poor</option>
          <option value="1">1 - Very poor</option>
        </select>
      </label>
      <label className="block text-sm font-semibold">
        Title
        <input
          className={inputClass}
          name="title"
          required
          minLength={3}
          maxLength={120}
        />
      </label>
      <label className="block text-sm font-semibold">
        Review
        <textarea
          className={`${inputClass} min-h-24`}
          name="body"
          required
          minLength={10}
          maxLength={3000}
        />
      </label>
      <Status state={state} />
      <button className="hover:bg-muted min-h-11 rounded-md border px-4 font-semibold">
        Submit for moderation
      </button>
    </form>
  );
}
