"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { Building2, MapPin, Phone } from "lucide-react";
import type { AgencyDetail } from "@/lib/agency-detail";

export type AgencyCardData = {
  name: string;
  slug: string;
  logoUrl: string | null;
  licenseNumber: string | null;
  contactPerson: string | null;
  phone: string;
  address: string;
  city: string;
  province: string;
  description: string;
};

export function AgencyCard({
  agency,
  maidCount,
}: {
  agency: AgencyCardData;
  maidCount: number;
}) {
  const [failed, setFailed] = useState(false);
  const location = [agency.city, agency.province].filter(Boolean).join(", ");

  return (
    <section className="rounded-2xl border border-[var(--border)] bg-white p-5">
      <h2 className="font-display text-xl font-bold">About this agency</h2>
      <div className="mt-3 flex items-center gap-3">
        <span className="bg-muted grid size-12 shrink-0 place-items-center overflow-hidden rounded-full border">
          {agency.logoUrl && !failed ? (
            <Image
              src={agency.logoUrl}
              alt={`${agency.name} logo`}
              width={48}
              height={48}
              className="h-full w-full object-cover"
              unoptimized
              onError={() => setFailed(true)}
            />
          ) : (
            <Building2 aria-hidden="true" className="text-muted-foreground size-6" />
          )}
        </span>
        <Link href={`/agencies/${agency.slug}`} className="font-bold hover:underline">
          {agency.name}
        </Link>
      </div>

      <dl className="text-muted-foreground mt-3 space-y-1.5 text-sm">
        {agency.licenseNumber && (
          <div>
            <dt className="inline font-semibold text-black">Licence:</dt>
            <dd className="inline">{agency.licenseNumber}</dd>
          </div>
        )}
        {agency.contactPerson && (
          <div>
            <dt className="inline font-semibold text-black">Contact person:</dt>
            <dd className="inline">{agency.contactPerson}</dd>
          </div>
        )}
        <div className="inline-flex items-center gap-1.5">
          <Phone aria-hidden="true" className="size-4" />
          <a className="hover:underline" href={`tel:${agency.phone}`}>
            {agency.phone}
          </a>
        </div>
        <div className="flex items-start gap-1.5">
          <MapPin aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <span>
            {agency.address}
            {location ? `, ${location}` : ""}
          </span>
        </div>
      </dl>

      {agency.description && (
        <p className="text-muted-foreground mt-3 text-sm leading-6">
          {agency.description}
        </p>
      )}

      <Link
        href={`/agencies/${agency.slug}`}
        className="mt-4 inline-flex min-h-11 w-full items-center justify-center rounded-md border border-[var(--border)] px-4 text-sm font-bold hover:bg-[var(--muted)]"
      >
        View all {maidCount} maid{maidCount === 1 ? "" : "s"} from this agency
      </Link>
    </section>
  );
}