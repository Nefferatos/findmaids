import Link from "next/link";
import { MaidResultCard } from "@/components/maid-result-card";
import { MaidSearchForm } from "@/components/maid-search-form";
import { MaidSearchShell } from "@/components/maid-search-shell";
import { MaidSortSelect } from "@/components/maid-sort-select";
import {
  maidSearchHref,
  MAID_RESULTS_PER_PAGE,
  type MaidFilterChip,
  type MaidSearchFilters,
  type MaidSearchResult,
} from "@/lib/maid-search";

/** Shared results explorer reused by the global search and the per-agency page. */
export function MaidSearchExplorer({
  filters,
  result,
  agencies,
  queryString,
  chips,
  failed,
  basePath,
  alert,
}: {
  filters: MaidSearchFilters;
  result: MaidSearchResult;
  agencies: { id: string; name: string }[];
  queryString: string;
  chips: MaidFilterChip[];
  failed: boolean;
  basePath: string;
  alert?: React.ReactNode;
}) {
  const rangeStart =
    result.total === 0 ? 0 : (result.page - 1) * MAID_RESULTS_PER_PAGE + 1;
  const rangeEnd = Math.min(result.total, result.page * MAID_RESULTS_PER_PAGE);

  return (
    <>
      <div className="fm-active-filters" aria-label="Active filters" hidden={chips.length === 0}>
        {chips.length > 0 && (
          <>
            <span className="fm-active-filters-label">Active filters</span>
            {chips.map((chip) => (
              <Link key={chip.key} href={chip.href} className="fm-active-chip" aria-label={`Remove filter: ${chip.label}`}>
                {chip.label}
                <span aria-hidden="true">×</span>
              </Link>
            ))}
            <Link href={basePath} className="fm-active-clear">Clear all</Link>
          </>
        )}
      </div>

      <MaidSearchShell
        activeCount={chips.length}
        filters={
          <MaidSearchForm
            agencies={agencies}
            defaults={filters}
            signature={queryString}
            basePath={basePath}
          />
        }
        results={
          <>
            <div className="fm-results-toolbar">
              <p className="fm-results-summary" role="status" aria-live="polite">
                {failed ? (
                  "Search is temporarily unavailable."
                ) : result.total === 0 ? (
                  "No maids match these filters."
                ) : (
                  <>
                    Showing <strong>{rangeStart}</strong>–
                    <strong>{rangeEnd}</strong> of{" "}
                    <strong>{result.total.toLocaleString()}</strong>{" "}
                    {result.total === 1 ? "maid" : "maids"}
                  </>
                )}
                {result.pages > 1 && (
                  <span className="fm-results-page-info">
                    Page {result.page} of {result.pages}
                  </span>
                )}
              </p>
              <MaidSortSelect value={filters.sort} baseQuery={queryString} basePath={basePath} />
            </div>

            {alert}

            {failed ? (
              <div className="fm-empty">
                <h2>We couldn&apos;t run this search</h2>
                <p>The maid search is temporarily unavailable. Please refresh the page or try again in a moment.</p>
                <Link href={basePath} className="fm-btn fm-btn-orange">Reset search</Link>
              </div>
            ) : result.maids.length > 0 ? (
              <div className="fm-maid-grid">
                {result.maids.map((maid) => (
                  <MaidResultCard key={maid.id} maid={maid} />
                ))}
              </div>
            ) : (
              <div className="fm-empty">
                <h2>No maids match those filters</h2>
                <p>Try removing a filter or widening the salary, age or nationality ranges. Approved agencies publish new profiles regularly.</p>
                <Link href={basePath} className="fm-btn fm-btn-orange">Clear all filters</Link>
              </div>
            )}

            {result.pages > 1 && (
              <nav className="fm-pagination" aria-label="Pagination">
                {result.page > 1 && (
                  <Link className="fm-page-link" href={maidSearchHref(filters, result.page - 1, basePath)} rel="prev">Previous</Link>
                )}
                {Array.from({ length: result.pages }, (_, index) => index + 1)
                  .filter((number) => number === 1 || number === result.pages || Math.abs(number - result.page) <= 2)
                  .map((number) => (
                    <Link key={number} href={maidSearchHref(filters, number, basePath)} className={`fm-page-link${number === result.page ? "is-current" : ""}`} aria-current={number === result.page ? "page" : undefined}>
                      {number}
                    </Link>
                  ))}
                {result.page < result.pages && (
                  <Link className="fm-page-link" href={maidSearchHref(filters, result.page + 1, basePath)} rel="next">Next</Link>
                )}
              </nav>
            )}

            <p className="fm-results-note">
              Listing published maid profiles from approved agencies. Confirm availability, fees and terms directly with the agency.
            </p>
          </>
        }
      />
    </>
  );
}