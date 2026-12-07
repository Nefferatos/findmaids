"use client";

import { useState, type FormEvent } from "react";
import { Turnstile } from "@marsidev/react-turnstile";
import { getFirstTouch } from "@/lib/attribution-client";

const inputClass =
  "mt-1 block min-h-11 w-full rounded-md border bg-white px-3 py-2 text-base";

/**
 * Sidebar enquiry form. Submits to `/api/enquiries` with `agencyId` and
 * `maidId` so the lead is linked to both this maid and her agency.
 */
export function EnquiryCard({
  agencyId,
  agencyName,
  maidId,
  maidName,
  maidReference,
}: {
  agencyId: string;
  agencyName: string;
  maidId: string;
  maidName: string;
  maidReference: string;
}) {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const [turnstileToken, setTurnstileToken] = useState("");

  const defaultMessage = `Hi, I'm interested in ${maidName} (ref ${maidReference}). Is she available for an interview?`;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/enquiries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          agencyId,
          maidId,
          name: data.get("name"),
          email: data.get("email"),
          phone: data.get("phone") || "",
          message: data.get("message"),
          consentGiven: true,
          turnstileToken,
          acquisitionSource: getFirstTouch(),
        }),
      });
      const result = (await response.json()) as {
        message?: string;
        error?: string;
      };
      if (!response.ok) {
        setError(result.error ?? "Unable to send your enquiry.");
        return;
      }
      setDone(true);
    } catch {
      setError("We couldn't send your enquiry. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section id="enquire" className="rounded-2xl border border-[var(--border)] bg-white p-5">
      <h2 className="font-display text-xl font-bold">Ask about {maidName}</h2>
      <p className="text-muted-foreground mt-1 text-sm">
        Your enquiry goes to {agencyName}.
      </p>

      {done ? (
        <p role="status" className="text-primary mt-4 text-sm font-semibold">
          Thank you. Your enquiry has been sent to {agencyName}.
        </p>
      ) : (
        <form onSubmit={submit} className="mt-4 space-y-3">
          <label className="block text-sm font-semibold">
            Name
            <input className={inputClass} name="name" required minLength={2} maxLength={100} autoComplete="name" />
          </label>
          <label className="block text-sm font-semibold">
            Phone
            <input className={inputClass} name="phone" type="tel" maxLength={40} autoComplete="tel" />
          </label>
          <label className="block text-sm font-semibold">
            Email
            <input className={inputClass} name="email" type="email" required maxLength={254} autoComplete="email" />
          </label>
          <label className="block text-sm font-semibold">
            Message
            <textarea
              className={`${inputClass} min-h-28`}
              name="message"
              required
              minLength={5}
              maxLength={4000}
              defaultValue={defaultMessage}
            />
          </label>
          <label className="hidden" aria-hidden="true">
            Leave this field blank
            <input tabIndex={-1} autoComplete="off" name="website" />
          </label>
          <label className="flex items-start gap-3 text-sm leading-6">
            <input className="mt-1 size-4" type="checkbox" name="consentGiven" required />
            <span>
              I consent to FindMaids sharing these details with {agencyName} to
              respond to this enquiry.
            </span>
          </label>
          {process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY && (
            <Turnstile
              siteKey={process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY}
              onSuccess={setTurnstileToken}
              onExpire={() => setTurnstileToken("")}
            />
          )}
          {error && (
            <p role="alert" className="text-sm text-red-700">
              {error}
            </p>
          )}
          <button
            type="submit"
            className="min-h-11 w-full rounded-md bg-orange-500 px-4 font-bold text-white hover:brightness-95"
            disabled={busy}
          >
            {busy ? "Sending…" : "Send enquiry"}
          </button>
        </form>
      )}
    </section>
  );
}