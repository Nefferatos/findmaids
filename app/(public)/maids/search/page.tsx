import Link from "next/link";
import "../maids.css";
import { auth } from "@/auth";
import { AgencyBannerTile } from "@/components/agency-banner-tile";
import { MaidSearchExplorer } from "@/components/maid-search-explorer";
import { getHomepageAgencyBanners, type HomeAgencyBanner } from "@/lib/home";
import { EmailMeMatches } from "@/components/email-me-matches";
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

export const metadata = {
  title: "Search maids | FindMaids",
  description:
    "Search maid profiles by name, reference code, helper type, nationality, language, age, salary, experience or agency. FindMaids lists profiles published by approved Singapore maid agencies.",
};

type SearchParams = Record<string, string | string[] | undefined>;

function currentPage(params: SearchParams) {
  const value = Array.isArray(params.page) ? params.page[0] : params.page;
  const page = Number(value);
  return Number.isFinite(page) && page > 0 ? Math.floor(page) : 1;
}

export default async function MaidSearchPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const filters = parseMaidSearchParams(params);
  const page = currentPage(params);
  const session = await auth();
  const authenticated = Boolean(session?.user?.id);

  let result: MaidSearchResult = { maids: [], total: 0, page, pages: 1 };
  let agencies: { id: string; name: string }[] = [];
  let banners: HomeAgencyBanner[] = [];
  let failed = false;
  try {
    [result, agencies, banners] = await Promise.all([
      searchMaids(filters, { page, authenticated }),
      getMaidSearchAgencies(),
      getHomepageAgencyBanners({ limit: 3 }),
    ]);
  } catch (error) {
    failed = true;
    logger.error(
      { errorType: error instanceof Error ? error.name : "unknown" },
      "Unable to run the maid search",
    );
  }

  const queryString = maidSearchQueryString(filters);
  const agencyName =
    agencies.find((agency) => agency.id === filters.agencyId)?.name ?? null;
  const chips = maidFilterChips(filters, { agencyName });

  return (
    <div className="fm-search-page fm-explorer">
      <nav className="fm-breadcrumb" aria-label="Breadcrumb">
        <Link href="/">Home</Link>
        <span aria-hidden="true">›</span>
        <span>Search maids</span>
      </nav>

      <header className="fm-explorer-head">
        <h1 className="fm-explorer-title">
          Search Maids
          <span className="fm-explorer-badge">
            {result.total.toLocaleString()} available
          </span>
        </h1>
        <p className="fm-explorer-desc">
          Browse maid profiles published by approved Singapore maid agencies.
          Filter by helper type, nationality, language, age, salary, care
          experience or agency, then open a profile to contact the agency
          directly.
        </p>
      </header>

      <MaidSearchExplorer
        filters={filters}
        result={result}
        agencies={agencies}
        queryString={queryString}
        chips={chips}
        failed={failed}
        basePath="/maids/search"
        alert={
          <EmailMeMatches
            agencyName={agencyName ?? "approved agencies"}
            agencyId={filters.agencyId}
            filters={filters}
          />
        }
      />

      {banners.length > 0 && (
        <section className="fm-featured-agencies" aria-label="Featured agencies">
          <p className="fm-ads-label">FEATURED AGENCIES</p>
          <div className="fm-featured-grid">
            {banners.map((banner) => (
              <AgencyBannerTile key={banner.id} banner={banner} variant="compact" />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}