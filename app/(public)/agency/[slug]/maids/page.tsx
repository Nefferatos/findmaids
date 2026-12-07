import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { auth } from "@/auth";
import { DataUnavailable } from "@/components/data-unavailable";
import { MaidSearchExplorer } from "@/components/maid-search-explorer";
import { EmailMeMatches } from "@/components/email-me-matches";
import { getAgencyDetail } from "@/lib/agency-detail";
import { logger } from "@/lib/logger";
import {
  getMaidSearchAgencies,
  maidFilterChips,
  maidSearchQueryString,
  parseMaidSearchParams,
  searchMaids,
  type MaidSearchResult,
} from "@/lib/maid-search";

export const dynamic = "force-dynamic";

const loadAgency = cache((slug: string) =>
  getAgencyDetail(slug, { authenticated: false }),
);

type SearchParams = Record<string, string | string[] | undefined>;

function currentPage(params: SearchParams) {
  const value = Array.isArray(params.page) ? params.page[0] : params.page;
  const page = Number(value);
  return Number.isFinite(page) && page > 0 ? Math.floor(page) : 1;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  let agency = null;
  try {
    agency = await loadAgency(slug);
  } catch {
    return { title: "Maid agency maids | FindMaids" };
  }
  if (!agency) notFound();
  return {
    title: `${agency.name} Maids | FindMaids`,
    description: `Browse ${agency.maidCount} maid profiles published by ${agency.name}, a licensed Singapore maid agency.`,
    alternates: { canonical: `/agency/${slug}/maids` },
  };
}

export default async function AgencyMaidsPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { slug } = await params;
  const query = await searchParams;
  const filters = parseMaidSearchParams(query);
  const page = currentPage(query);
  const session = await auth();
  const authenticated = Boolean(session?.user?.id);

  let agency = null;
  let agencyFailed = false;
  try {
    agency = await loadAgency(slug);
  } catch (error) {
    agencyFailed = true;
    logger.error(
      { errorType: error instanceof Error ? error.name : "unknown", slug },
      "Unable to load agency for maid list",
    );
  }
  if (agencyFailed)
    return (
      <DataUnavailable
        title="This agency could not be loaded"
        detail="The database did not answer in time. Please reload in a moment."
        backHref="/maid-agency"
        backLabel="Back to the agency directory"
      />
    );
  if (!agency) notFound();

  // Preset the agency filter: agency-owned maids only.
  const scoped: typeof filters = { ...filters, agencyId: agency.id };
  const basePath = `/agency/${slug}/maids`;

  let result: MaidSearchResult = { maids: [], total: 0, page, pages: 1 };
  let agencies: { id: string; name: string }[] = [];
  let failed = false;
  try {
    [result, agencies] = await Promise.all([
      searchMaids(scoped, { page, authenticated }),
      getMaidSearchAgencies(),
    ]);
  } catch (error) {
    failed = true;
    logger.error(
      { errorType: error instanceof Error ? error.name : "unknown" },
      "Unable to run the agency maid search",
    );
  }

  const queryString = maidSearchQueryString(scoped);
  // Agency select still shows all agencies, but navigating away uses basePath.
  const chips = maidFilterChips(scoped, { base: basePath });

  return (
    <div className="fm-search-page fm-explorer">
      <nav className="fm-breadcrumb" aria-label="Breadcrumb">
        <Link href="/">Home</Link>
        <span aria-hidden="true">›</span>
        <Link href="/maids/search">Maid</Link>
        <span aria-hidden="true">›</span>
        <Link href="/maid-agency">Maid agency</Link>
        <span aria-hidden="true">›</span>
        <span>{agency.name}</span>
      </nav>

      <header className="fm-agency-maids-head">
        <div className="flex flex-wrap items-start gap-4">
          <span className="bg-muted grid h-16 w-28 shrink-0 place-items-center overflow-hidden rounded-md border">
            {agency.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={agency.logoUrl} alt={`${agency.name} logo`} className="h-full w-full object-contain" />
            ) : (
              <span className="text-muted-foreground text-xs font-bold">No logo</span>
            )}
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="font-display text-2xl font-bold sm:text-3xl">
              {agency.name} · {agency.maidCount} maids
            </h1>
            {agency.licenseNumber && (
              <span className="mt-1 inline-flex items-center rounded-md bg-green-100 px-2.5 py-1 text-xs font-bold text-green-700">
                MOM Licence No: {agency.licenseNumber}
              </span>
            )}
            {agency.website && (
              <a
                href={agency.website}
                target="_blank"
                rel="noopener nofollow"
                className="text-primary ml-2 text-sm font-semibold hover:underline"
              >
                {agency.website.replace(/^https?:\/\//, "")}
              </a>
            )}
          </div>
          <Link
            href={`/agencies/${agency.slug}`}
            className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-md border border-[var(--border)] px-4 text-sm font-bold hover:bg-[var(--muted)]"
          >
            Agency profile &amp; contact
          </Link>
        </div>
      </header>

      <MaidSearchExplorer
        filters={scoped}
        result={result}
        agencies={agencies}
        queryString={queryString}
        chips={chips}
        failed={failed}
        basePath={basePath}
        alert={
          <EmailMeMatches
            agencyName={agency.name}
            agencyId={agency.id}
            filters={scoped}
          />
        }
      />
    </div>
  );
}