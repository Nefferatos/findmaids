"use client";

import { EnquiryForm } from "@/components/forms";

/**
 * Sidebar enquiry card scoped to a specific maid and agency.
 * Renders the shared EnquiryForm with the maid prefilled in the message.
 */
export function EnquiryCard({
  agencyId,
  agencyName,
}: {
  agencyId: string;
  agencyName: string;
}) {
  return (
    <section className="rounded-2xl border border-[var(--border)] bg-white p-5">
      <h2 className="font-display text-xl font-bold">Contact this agency</h2>
      <p className="text-muted-foreground mt-1 text-sm">
        Your enquiry goes to {agencyName}.
      </p>
      <EnquiryForm agencyId={agencyId} agencyName={agencyName} />
    </section>
  );
}
