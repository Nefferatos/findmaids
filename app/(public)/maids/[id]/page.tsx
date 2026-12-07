import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { auth } from "@/auth";
import { Check, Lock, Minus, Star } from "lucide-react";
import { Container } from "@/components/site";
import { DataUnavailable } from "@/components/data-unavailable";
import { BackButton } from "@/components/maid-profile/back-button";
import { HeroPhoto } from "@/components/maid-profile/hero-photo";
import { ActionButtons } from "@/components/maid-profile/action-buttons";
import { ShareRow } from "@/components/maid-profile/share-row";
import { SignInCard } from "@/components/maid-profile/sign-in-card";
import { EnquiryCard } from "@/components/maid-profile/enquiry-card";
import { AgencyCard } from "@/components/maid-profile/agency-card";
import { SimilarMaidCard } from "@/components/maid-profile/similar-maid-card";
import { MaidViewTracker } from "@/components/maid-profile/maid-view-tracker";
import { AgencyEnquiryWidget } from "@/components/agency-enquiry-widget";
import { getMaidDetail, nationalityFlag, shortNationality, type MaidDetail, type SimilarMaid } from "@/lib/maid-detail";
import { OTHER_INFORMATION_KEYS } from "@/lib/maid-profile";
import { logger } from "@/lib/logger";

export const dynamic = "force-dynamic";

const loadDetail = cache((id: string, authenticated: boolean) =>
  getMaidDetail(id, { authenticated }),
);

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  let maid: Awaited<ReturnType<typeof loadDetail>> = null;
  try {
    maid = await loadDetail(id, false);
  } catch {
    return { title: "Maid profile | FindMaids" };
  }
  if (!maid) notFound();
  return {
    title: `${maid.name} | FindMaids`,
    description: `${maid.name} — ${maid.nationality} maid profile published by ${maid.agency.name}.`,
  };
}

function fmtDate(value: Date | null | undefined): string {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en-SG", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(value);
}

function Stars({ rating }: { rating: number | null }) {
  return (
    <span
      className="inline-flex items-center gap-0.5"
      aria-label={rating ? `${rating} of 5` : "Not rated"}
    >
      {[1, 2, 3, 4, 5].map((n) => (
        <Star
          key={n}
          className={`size-3.5 ${
            rating && n <= rating ? "text-amber-500" : "text-muted-foreground"
          }`}
          fill={rating && n <= rating ? "currentColor" : "none"}
        />
      ))}
    </span>
  );
}

function languageList(languageSkills: Record<string, string>): string {
  const list = Object.entries(languageSkills)
    .filter(([, level]) => level && level !== "Zero")
    .map(([language, level]) => `${language} (${level})`);
  return list.length ? list.join(", ") : "Ask agency";
}

type Fact = { label: string; value: string; href?: string };

function FactCell({ fact }: { fact: Fact }) {
  return (
    <div className="rounded-xl border border-[var(--border)] bg-white p-3">
      <dt className="text-muted-foreground text-[0.66rem] font-bold uppercase tracking-wide">
        {fact.label}
      </dt>
      <dd className="mt-0.5 text-sm font-semibold">
        {fact.href ? (
          <a href={fact.href} className="text-primary hover:underline">
            {fact.value}
          </a>
        ) : (
          fact.value
        )}
      </dd>
    </div>
  );
}

function HeroCard({
  maid,
  authenticated,
}: {
  maid: MaidDetail;
  authenticated: boolean;
}) {
  const salary = maid.salary;
  const heightWeight =
    maid.heightCm || maid.weightKg
      ? [maid.heightCm ? `${maid.heightCm} cm` : "", maid.weightKg ? `${maid.weightKg} kg` : ""]
          .filter(Boolean)
          .join(" / ")
      : "Ask agency";

  const publicFacts: Fact[] = [
    { label: "Type", value: maid.placementType.trim() || "Ask agency" },
    {
      label: "Nationality",
      value: `${nationalityFlag(maid.nationality)} ${shortNationality(maid.nationality)}`,
    },
    { label: "Age", value: maid.age ? `${maid.age}` : "Ask agency" },
    { label: "Religion", value: maid.religion || "Ask agency" },
    { label: "Marital status", value: maid.maritalStatus || "Ask agency" },
    { label: "Education", value: maid.educationLevel || "Ask agency" },
    { label: "Languages", value: languageList(maid.languageSkills) },
    {
      label: "Expected salary",
      value: salary ? `S$${salary}/month` : "On enquiry",
      href: salary ? undefined : "#enquire",
    },
  ];

  const privateFacts: Fact[] = authenticated
    ? [
        { label: "Date of birth", value: fmtDate(maid.dateOfBirth) },
        { label: "Place of birth", value: maid.placeOfBirth || "Ask agency" },
        { label: "Height & weight", value: heightWeight },
        { label: "Children", value: maid.childrenCount != null ? `${maid.childrenCount}` : "Ask agency" },
        { label: "Siblings", value: maid.siblingsCount != null ? `${maid.siblingsCount}` : "Ask agency" },
        { label: "Off-days", value: maid.offDaysPerMonth != null ? `${maid.offDaysPerMonth}/month` : "Ask agency" },
      ]
    : [];

  return (
    <section className="rounded-2xl border border-[var(--border)] bg-white p-4 sm:p-6">
      <div className="grid gap-5 md:grid-cols-[240px_minmax(0,1fr)]">
        <div>
          <HeroPhoto
            src={authenticated ? maid.photoUrl : null}
            name={maid.name}
            authenticated={authenticated}
          />
          <div className="mt-3">
            <ActionButtons
              maidId={maid.id}
              authenticated={authenticated}
              biodataHref={`/api/maids/${maid.id}/biodata`}
            />
          </div>
          <div className="mt-3">
            <ShareRow title={maid.name} />
          </div>
        </div>

        <div className="min-w-0">
          <div className="flex flex-wrap gap-2">
            {maid.placementType && (
              <span className="rounded-full bg-[var(--muted)] px-3 py-1 text-xs font-bold uppercase">
                {maid.placementType}
              </span>
            )}
            <span className="rounded-full bg-[var(--muted)] px-3 py-1 text-xs font-bold">
              {nationalityFlag(maid.nationality)} {shortNationality(maid.nationality)}
            </span>
          </div>
          <h1 className="font-display mt-2 text-3xl font-bold tracking-tight sm:text-4xl">
            {maid.name}
          </h1>
          <p className="text-muted-foreground mt-1 text-sm">
            Ref. {maid.reference} / Updated {fmtDate(maid.updatedAt)} /{" "}
            {maid.viewCount} view{maid.viewCount === 1 ? "" : "s"}
          </p>

          <dl className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {publicFacts.map((fact) => (
              <FactCell key={fact.label} fact={fact} />
            ))}
          </dl>

          <div className="mt-4">
            {authenticated ? (
              <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {privateFacts.map((fact) => (
                  <FactCell key={fact.label} fact={fact} />
                ))}
              </dl>
            ) : (
              <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-[var(--border)] bg-[var(--muted)]/40 px-4 py-5 text-center">
                <span className="text-muted-foreground inline-flex items-center gap-1.5 text-sm font-semibold">
                  <Lock aria-hidden="true" className="size-4" />
                  Login to view
                </span>
                <Link
                  href="/login"
                  className="bg-primary inline-flex min-h-11 w-full max-w-xs items-center justify-center rounded-md px-4 text-sm font-bold text-white"
                >
                  Log in to see her full details
                </Link>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

function ProfileSections({
  maid,
  authenticated,
}: {
  maid: MaidDetail;
  authenticated: boolean;
}) {
  const skills = Object.entries(maid.workAreas).filter(
    ([, area]) => area.willing || area.experience || area.rating || area.note,
  );
  const otherKeys = OTHER_INFORMATION_KEYS as readonly string[];
  const employments = maid.employmentHistory;

  return (
    <>
      {!authenticated && <SignInCard name={maid.name} />}

      <section className="rounded-2xl border border-[var(--border)] bg-white p-5">
        <h2 className="font-display text-xl font-bold">Other information</h2>
        <ul className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
          {otherKeys.map((key) => {
            const yes = maid.otherInformation[key] === true;
            return (
              <li key={key} className="flex items-center gap-2 text-sm">
                {yes ? (
                  <Check aria-hidden="true" className="size-4 shrink-0 text-green-600" />
                ) : (
                  <Minus aria-hidden="true" className="text-muted-foreground size-4 shrink-0" />
                )}
                {key}
              </li>
            );
          })}
        </ul>
      </section>

      <section className="rounded-2xl border border-[var(--border)] bg-white p-5">
        <h2 className="font-display text-xl font-bold">Skills</h2>
        {skills.length === 0 ? (
          <p className="text-muted-foreground mt-2 text-sm">No skills recorded.</p>
        ) : (
          <ul className="mt-3 divide-y divide-[var(--border)]">
            {skills.map(([name, area]) => (
              <li key={name} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div className="min-w-0">
                  <p className="font-semibold">{name}</p>
                  {area.note && (
                    <p className="text-muted-foreground text-sm">{area.note}</p>
                  )}
                </div>
                <div className="flex items-center gap-3">
                  {area.willing && (
                    <span className="rounded-full bg-green-100 px-2 py-0.5 text-xs font-bold text-green-700">
                      Willing
                    </span>
                  )}
                  <Stars rating={area.rating} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-2xl border border-[var(--border)] bg-white p-5">
        <h2 className="font-display text-xl font-bold">Employment record</h2>
        {employments.length === 0 ? (
          <p className="text-muted-foreground mt-2 text-sm">No employment record.</p>
        ) : (
          <ol className="mt-3 space-y-4">
            {employments.map((entry, index) => (
              <li key={index} className="flex gap-3">
                <span className="text-primary font-display text-lg font-bold">
                  {index + 1}.
                </span>
                <div className="min-w-0">
                  <p className="font-semibold">
                    {[entry.from, entry.country].filter(Boolean).join(" – ") ||
                      "Employment"}
                  </p>
                  {entry.duties && (
                    <p className="text-muted-foreground mt-0.5 text-sm">
                      {entry.duties}
                    </p>
                  )}
                  {[entry.from, entry.to].filter(Boolean).length > 0 && (
                    <span className="text-muted-foreground text-xs">
                      {[entry.from, entry.to].filter(Boolean).join(" – ")}
                    </span>
                  )}
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>

      <section className="rounded-2xl border border-[var(--border)] bg-white p-5">
        <h2 className="font-display text-xl font-bold">Introduction</h2>
        {authenticated ? (
          maid.introduction ? (
            <p className="text-muted-foreground mt-2 whitespace-pre-line text-sm leading-6">
              {maid.introduction}
            </p>
          ) : (
            <p className="text-muted-foreground mt-2 text-sm">
              No introduction recorded.
            </p>
          )
        ) : (
          <p className="mt-2 text-sm">
            <Link
              href="/login"
              className="text-primary inline-flex items-center gap-1.5 font-semibold hover:underline"
            >
              <Lock aria-hidden="true" className="size-4" />
              Log in to read her full introduction
            </Link>
          </p>
        )}
      </section>
    </>
  );
}

function SimilarMaids({
  maids,
  authenticated,
}: {
  maids: SimilarMaid[];
  authenticated: boolean;
}) {
  return (
    <section className="rounded-2xl border border-[var(--border)] bg-white p-5">
      <div className="flex items-center justify-between">
        <h2 className="font-display text-xl font-bold">Similar maids</h2>
        <Link href="/maids" className="text-primary text-sm font-bold hover:underline">
          See more…
        </Link>
      </div>
      {maids.length === 0 ? (
        <p className="text-muted-foreground mt-3 text-sm">
          No similar maids right now.
        </p>
      ) : (
        <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {maids.map((m) => (
            <SimilarMaidCard key={m.id} maid={m} authenticated={authenticated} />
          ))}
        </div>
      )}
    </section>
  );
}

function Sidebar({ maid }: { maid: MaidDetail }) {
  return (
    <aside className="space-y-6 lg:sticky lg:top-6">
      <EnquiryCard
        agencyId={maid.agency.id}
        agencyName={maid.agency.name}
        maidId={maid.id}
        maidName={maid.name}
        maidReference={maid.reference}
      />
      <AgencyCard agency={maid.agency} maidCount={maid.agencyMaidCount} />
    </aside>
  );
}

export default async function MaidProfilePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const session = await auth();
  const authenticated = Boolean(session?.user?.id);

  let maid: Awaited<ReturnType<typeof loadDetail>> = null;
  let loadFailed = false;
  try {
    maid = await loadDetail(id, authenticated);
  } catch (error) {
    loadFailed = true;
    logger.error(
      {
        errorType: error instanceof Error ? error.name : "unknown",
        reason: error instanceof Error ? error.message : "unknown",
        maidId: id,
      },
      "Unable to load maid profile",
    );
  }

  if (loadFailed)
    return (
      <DataUnavailable
        title="This maid profile could not be loaded"
        detail="The database did not answer in time, so the profile is not shown. The listing has not been removed - please reload in a moment."
        backHref="/maids"
        backLabel="Back to maid search"
      />
    );
  if (!maid) notFound();

  return (
    <>
      <MaidViewTracker maidId={maid.id} />
      <Container className="py-6 sm:py-10">
        <nav aria-label="Breadcrumb" className="text-muted-foreground text-sm">
          <ol className="flex flex-wrap items-center gap-x-1.5">
            <li>
              <Link href="/" className="hover:underline">
                Home
              </Link>
            </li>
            <li aria-hidden="true">/</li>
            <li>
              <Link href="/maids" className="hover:underline">
                Maids
              </Link>
            </li>
            <li aria-hidden="true">/</li>
            <li>{shortNationality(maid.nationality)}</li>
            <li aria-hidden="true">/</li>
            <li>{maid.placementType}</li>
            <li aria-hidden="true">/</li>
            <li className="font-semibold text-black">{maid.name}</li>
          </ol>
        </nav>
        <div className="mt-3">
          <BackButton />
        </div>

        <div className="mt-4 grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <div className="min-w-0 space-y-6">
            <HeroCard maid={maid} authenticated={authenticated} />
            <ProfileSections maid={maid} authenticated={authenticated} />
            <SimilarMaids maids={maid.similarMaids} authenticated={authenticated} />
          </div>
          <Sidebar maid={maid} />
        </div>
      </Container>
      <AgencyEnquiryWidget />
    </>
  );
}