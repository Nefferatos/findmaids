"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { Lock, Star } from "lucide-react";
import { ShortlistHeart } from "@/components/maid-profile/action-buttons";
import { nationalityFlag, shortNationality } from "@/lib/maid-flags";
import type { SimilarMaid } from "@/lib/maid-detail";

const tagStyles: Record<string, string> = {
  Featured: "bg-amber-500 text-white",
  New: "bg-green-600 text-white",
};

export function SimilarMaidCard({
  maid,
  authenticated,
}: {
  maid: SimilarMaid;
  authenticated: boolean;
}) {
  const [failed, setFailed] = useState(false);
  const showPhoto = Boolean(maid.photoUrl) && !failed;
  const flag = nationalityFlag(maid.nationality);

  return (
    <article className="overflow-hidden rounded-xl border border-[var(--border)] bg-white">
      <div className="bg-muted relative aspect-[100/125] overflow-hidden">
        <Link href={`/maids/${maid.id}`} className="block size-full">
          {showPhoto ? (
            <Image
              src={maid.photoUrl as string}
              alt=""
              fill
              sizes="(min-width:1024px) 25vw, 50vw"
              loading="lazy"
              className="object-cover object-top"
              style={authenticated ? undefined : { filter: "blur(12px)" }}
              unoptimized
              onError={() => setFailed(true)}
            />
          ) : (
            <span className="text-muted-foreground grid size-full place-items-center text-sm font-bold">
              {maid.nationality}
            </span>
          )}
        </Link>

        {maid.placementType && (
          <span className="absolute left-2 top-2 rounded bg-black/60 px-2 py-0.5 text-[0.65rem] font-semibold text-white">
            {maid.placementType}
          </span>
        )}
        {maid.tag && (
          <span
            className={`absolute right-2 top-2 rounded px-2 py-0.5 text-[0.65rem] font-bold uppercase ${tagStyles[maid.tag]}`}
          >
            {maid.tag}
          </span>
        )}
        <span className="absolute bottom-2 right-2 rounded-full bg-white/90 p-1">
          <ShortlistHeart maidId={maid.id} authenticated={authenticated} />
        </span>
        {!authenticated && (
          <span className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center text-white">
            <Lock aria-hidden="true" className="size-4" />
          </span>
        )}
      </div>

      <div className="p-3">
        <h3 className="truncate text-sm font-bold">
          <Link href={`/maids/${maid.id}`} className="hover:underline">
            {maid.name}
          </Link>
        </h3>
        <p className="text-muted-foreground text-xs">
          {flag && <span className="mr-1">{flag}</span>}
          {shortNationality(maid.nationality)}
          {maid.age ? ` · Age ${maid.age}` : ""}
        </p>
        {maid.agencyName && (
          <p className="text-muted-foreground truncate text-xs">
            {maid.agencySlug ? (
              <Link href={`/agencies/${maid.agencySlug}`} className="hover:underline">
                {maid.agencyName}
              </Link>
            ) : (
              maid.agencyName
            )}
          </p>
        )}

        <div className="mt-2 text-sm font-semibold">
          {!authenticated ? (
            <Link href="/login" className="text-primary hover:underline">
              Login to view
            </Link>
          ) : maid.salary !== null ? (
            <span>
              ${maid.salary.toLocaleString()}/mo
              {maid.offDayPay && (
                <span className="text-muted-foreground ml-1 text-xs">+off-day pay</span>
              )}
            </span>
          ) : (
            <a href="#enquire" className="text-primary hover:underline">
              Salary on enquiry
            </a>
          )}
        </div>

        <p className="text-muted-foreground mt-1 flex items-center gap-1 text-[0.7rem]">
          <Star aria-hidden="true" className="size-3" />
          {maid.postedLabel}
        </p>
      </div>
    </article>
  );
}
