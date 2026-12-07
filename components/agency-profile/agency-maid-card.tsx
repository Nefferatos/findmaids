"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Lock, Star } from "lucide-react";
import { ShortlistHeart } from "@/components/maid-profile/action-buttons";
import type { AgencyMaidPreview } from "@/lib/agency-detail";

const tagStyles: Record<string, string> = {
  Featured: "bg-amber-500 text-white",
  New: "bg-green-600 text-white",
};

function Stars({ rating }: { rating: number | null }) {
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={rating ? `${rating} of 5` : "Not rated"}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star
          key={n}
          className={`size-3.5 ${rating && n <= rating ? "text-amber-500" : "text-muted-foreground"}`}
          fill={rating && n <= rating ? "currentColor" : "none"}
        />
      ))}
    </span>
  );
}

export function AgencyMaidCard({
  maid,
  authenticated,
}: {
  maid: AgencyMaidPreview;
  authenticated: boolean;
}) {
  const [failed, setFailed] = useState(false);
  const showPhoto = Boolean(maid.photoUrl) && !failed;
  const href = `/maids/${maid.id}`;
  const languages = maid.languages.length
    ? maid.languages.join(", ")
    : Object.entries(maid.languageSkills)
        .filter(([, level]) => level && level !== "Zero")
        .map(([language]) => language)
        .join(", ");
  const skills = Object.entries(maid.workAreas).filter(
    ([, area]) => area.willing || area.experience || area.rating || area.note,
  );

  return (
    <article className="group relative">
      <div className="bg-muted relative aspect-[100/125] overflow-hidden rounded-t-xl border border-b-0 border-[var(--border)]">
        <Link href={href} className="block size-full">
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
            <span className="text-muted-foreground grid size-full place-items-center text-xs font-bold">
              {maid.nationalityLabel}
            </span>
          )}
        </Link>
        {maid.placementType && (
          <span className="absolute left-2 top-2 rounded bg-black/60 px-2 py-0.5 text-[0.65rem] font-semibold text-white">
            {maid.placementType}
          </span>
        )}
        {maid.tag && (
          <span className={`absolute right-2 top-2 rounded px-2 py-0.5 text-[0.65rem] font-bold uppercase ${tagStyles[maid.tag]}`}>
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

      <div className="rounded-b-xl border border-[var(--border)] p-3">
        <h3 className="truncate text-sm font-bold">
          <Link href={href} className="hover:underline">{maid.name}</Link>
        </h3>
        <p className="text-muted-foreground text-xs">
          {maid.flag && <span className="mr-1">{maid.flag}</span>}
          {maid.nationalityLabel}
          {maid.age ? ` · Age ${maid.age}` : ""}
        </p>
        <div className="mt-1.5 text-sm font-semibold">
          {!authenticated ? (
            <Link href="/login" className="text-primary hover:underline">Login to view</Link>
          ) : maid.salary !== null ? (
            <span>
              ${maid.salary.toLocaleString()}/mo
              {maid.offDayPay && <span className="text-muted-foreground ml-1 text-xs">+off-day pay</span>}
            </span>
          ) : (
            <Link href={`/maids/${maid.id}#enquire`} className="text-primary hover:underline">Salary on enquiry</Link>
          )}
        </div>
        <p className="text-muted-foreground mt-1 text-[0.7rem]">{maid.postedLabel}</p>
      </div>

      <div className="pointer-events-none absolute left-full top-0 z-20 ml-2 hidden w-80 rounded-xl border border-[var(--border)] bg-white p-4 opacity-0 shadow-xl transition-opacity group-hover:opacity-100 lg:block">
        {authenticated ? (
          <>
            <p className="font-display text-lg font-bold">{maid.name}</p>
            <p className="text-muted-foreground text-xs">
              Ref. {maid.reference} · {maid.nationalityLabel}
              {maid.age ? ` · Age ${maid.age}` : ""}
            </p>
            <dl className="mt-2 space-y-1 text-xs">
              <div><dt className="text-muted-foreground inline font-semibold">Type: </dt><dd className="inline">{maid.placementType || "—"}</dd></div>
              {maid.religion && <div><dt className="text-muted-foreground inline font-semibold">Religion: </dt><dd className="inline">{maid.religion}</dd></div>}
              {maid.educationLevel && <div><dt className="text-muted-foreground inline font-semibold">Education: </dt><dd className="inline">{maid.educationLevel}</dd></div>}
              <div><dt className="text-muted-foreground inline font-semibold">Languages: </dt><dd className="inline">{languages || "Ask agency"}</dd></div>
              <div><dt className="text-muted-foreground inline font-semibold">Pork: </dt><dd className="inline">eat {maid.eatPork ? "yes" : "no"}, handle {maid.handlePork ? "yes" : "no"}</dd></div>
              <div><dt className="text-muted-foreground inline font-semibold">Off-day pay: </dt><dd className="inline">{maid.offDayPay ? "yes" : "no"}</dd></div>
            </dl>
            {skills.length > 0 && (
              <div className="mt-2">
                <p className="text-muted-foreground text-xs font-bold uppercase">Skills</p>
                <ul className="mt-1 space-y-1">
                  {skills.slice(0, 3).map(([name, area]) => (
                    <li key={name} className="flex items-center justify-between gap-2 text-xs">
                      <span>{name}</span>
                      <Stars rating={area.rating} />
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {maid.employment.length > 0 && (
              <p className="text-muted-foreground mt-2 line-clamp-3 text-xs">
                {maid.employment.slice(0, 2).map((entry) => `${entry.from || "—"}–${entry.to || "—"} ${entry.country || ""}`).join(" · ")}
              </p>
            )}
            {maid.introduction && (
              <p className="text-muted-foreground mt-2 line-clamp-3 text-xs">{maid.introduction}</p>
            )}
            <Link href={href} className="text-primary mt-3 inline-flex items-center gap-1 text-sm font-bold hover:underline">
              View full profile <ArrowRight aria-hidden="true" className="size-3.5" />
            </Link>
          </>
        ) : (
          <div className="text-center">
            <p className="text-muted-foreground text-sm font-semibold">Log in to see her full bio-data and photos</p>
            <Link href="/login" className="bg-primary mt-3 inline-flex min-h-10 w-full items-center justify-center rounded-md px-4 text-sm font-bold text-white">
              Log in / Register
            </Link>
          </div>
        )}
      </div>
    </article>
  );
}