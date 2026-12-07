"use client";

import { useState, type FormEvent } from "react";
import { Mail } from "lucide-react";
import { maidFilterChips } from "@/lib/maid-search-params";
import type { MaidSearchFilters } from "@/lib/maid-search-options";

/**
 * Inline "Email me matches" alert under the results toolbar. Saves the current
 * filter set so the agency can email matching biodata back.
 */
export function EmailMeMatches({
  agencyName,
  agencyId,
  filters,
}: {
  agencyName: string;
  agencyId: string;
  filters: MaidSearchFilters;
}) {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const labels = maidFilterChips(filters).map((chip) => chip.label);
  const summary = labels.length ? labels.join(", ") : "all currently listed maids";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/saved-search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, filters, agencyId }),
      });
      const data = (await response.json()) as { error?: string; message?: string };
      if (!response.ok) {
        setError(data.error ?? "Unable to save your alert.");
        return;
      }
      setSaved(true);
      setOpen(false);
    } catch {
      setError("We couldn't save your alert. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  const active = saved || open;

  return (
    <div className="rounded-md border bg-white p-4">
      <div className="flex flex-wrap items-center gap-3">
        <Mail aria-hidden="true" className="text-muted-foreground size-5" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold">
            Get maid biodata from {agencyName} by email
          </p>
          <p className="text-muted-foreground text-xs">
            We&apos;ll email you the maid biodata matching your search: {summary}
          </p>
        </div>
        {saved ? (
          <p role="status" className="text-primary text-sm font-semibold">
            Saved. We&apos;ll email you matches.
          </p>
        ) : (
          <button
            type="button"
            className="inline-flex min-h-11 items-center justify-center rounded-md bg-green-600 px-4 text-sm font-bold text-white hover:brightness-95"
            onClick={() => setOpen((value) => !value)}
            aria-expanded={open}
          >
            Email me matches
          </button>
        )}
      </div>

      {active && !saved && (
        <form className="mt-3 flex flex-wrap items-center gap-2" onSubmit={submit}>
          <input
            className="min-h-11 flex-1 rounded-md border bg-white px-3 py-2 text-sm"
            type="email"
            required
            maxLength={254}
            placeholder="you@example.com"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            autoComplete="email"
          />
          <button
            type="submit"
            className="inline-flex min-h-11 items-center justify-center rounded-md bg-green-600 px-4 text-sm font-bold text-white"
            disabled={busy}
          >
            {busy ? "Saving…" : "Save alert"}
          </button>
        </form>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}