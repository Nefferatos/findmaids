import type { Prisma } from "@/lib/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { publishedMaidWhere } from "@/lib/maids";
import { maidPhotoUrl } from "@/lib/maid-photo";
import { sampleAgencyVisibilityWhere } from "@/lib/sample-data";
import { unstable_cache } from "next/cache";

/**
 * Homepage data sources.
 *
 * The landing page mixes two different things and they must stay separate:
 *
 *  - `getHomepageAgencyBanners` – paid agency advertising. Only approved
 *    agencies with an active paid plan *and* an uploaded banner image appear.
 *    The banner image is the agency's own artwork, shown as-is.
 *  - `getHomepageMaidRows` – individual maid profiles published by approved
 *    agencies, grouped by nationality.
 *
 * Both read the existing `Agency`/`Maid`/`Subscription`/`AdPlacement` tables;
 * no extra tables or duplicated models are introduced.
 */

/** Nationality rows shown on the homepage, in directory order. */
export const HOME_MAID_NATIONALITIES = [
  "Filipino",
  "Indonesian",
  "Myanmar",
  "Indian",
] as const;

/** Cards shown per nationality row on the homepage. */
export const HOME_MAID_ROW_SIZE = 6;

/** Paid advertising banners on the homepage (2 columns x 6 rows). */
export const HOME_BANNER_LIMIT = 12;

/** "New" tag window for a freshly posted maid profile. */
const NEW_MAID_WINDOW_DAYS = 14;

export type HomeAgencyBanner = {
  id: string;
  name: string;
  slug: string;
  city: string;
  province: string;
  /** Agency-uploaded banner artwork. Never empty for a rendered tile. */
  bannerUrl: string;
  /** True when the agency also holds an active featured ad placement. */
  featured: boolean;
  createdAt: Date;
};

export type HomeMaid = {
  id: string;
  reference: string;
  name: string;
  nationality: string;
  age: number | null;
  placementType: string;
  photoUrl: string | null;
  postedAt: Date;
  /** "Today", "2 days ago", or a short date for older profiles. */
  postedLabel: string;
  tag: "Featured" | "New" | null;
  agencyName: string | null;
  agencySlug: string | null;
};

export type HomeMaidRow = {
  nationality: string;
  title: string;
  moreLabel: string;
  moreHref: string;
  maids: HomeMaid[];
};

const DAY_MS = 86_400_000;

/**
 * Relative posting label used on maid cards. Elapsed time is used (not calendar
 * days) so "Today" and "2 days ago" behave the same in every timezone.
 */
export function postedLabel(postedAt: Date, now: Date = new Date()): string {
  const elapsed = now.getTime() - postedAt.getTime();
  if (!Number.isFinite(elapsed) || elapsed < DAY_MS) return "Today";
  const days = Math.floor(elapsed / DAY_MS);
  if (days === 1) return "Yesterday";
  if (days < 30) return `${days} days ago`;
  return new Intl.DateTimeFormat("en-SG", {
    day: "numeric",
    month: "short",
  }).format(postedAt);
}

/**
 * A maid card shows one tag: "Featured" when her agency holds an active paid
 * placement, otherwise "New" while the profile is fresh, otherwise nothing.
 */
export function maidTag(
  postedAt: Date,
  featured: boolean,
  now: Date = new Date(),
): HomeMaid["tag"] {
  if (featured) return "Featured";
  const elapsed = now.getTime() - postedAt.getTime();
  if (Number.isFinite(elapsed) && elapsed < NEW_MAID_WINDOW_DAYS * DAY_MS)
    return "New";
  return null;
}

/** Featured placements first, then newest agencies. */
export function orderAgencyBanners(
  banners: HomeAgencyBanner[],
): HomeAgencyBanner[] {
  return [...banners].sort(
    (left, right) =>
      Number(right.featured) - Number(left.featured) ||
      right.createdAt.getTime() - left.createdAt.getTime(),
  );
}

function bannerUrl(value: string | null): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

/**
 * Advertising banners for the homepage.
 *
 * Eligibility mirrors the paid-plan rule used elsewhere in the directory: an
 * active subscription that has started, has not ended and has at least one paid
 * invoice. Agencies are read from the `agencies` table; agencies without a
 * banner image are skipped rather than rendered as empty tiles.
 *
 * `skip` lets the page split one ordered list between the main banner grid and
 * the smaller sidebar tiles without showing the same agency twice.
 */
const getCachedHomepageAgencyBanners = unstable_cache(
  async (limit: number, skip: number): Promise<HomeAgencyBanner[]> => {
    if (limit === 0) return [];
    const now = new Date();
    const visibility = sampleAgencyVisibilityWhere();
    const rows = await prisma.agency.findMany({
      where: {
        status: "APPROVED",
        bannerUrl: { not: null },
        subscriptions: {
          some: {
            status: "ACTIVE",
            startDate: { lte: now },
            OR: [{ endDate: null }, { endDate: { gte: now } }],
            payments: { some: { status: "PAID" } },
          },
        },
        ...(visibility ? { AND: [visibility] } : {}),
      },
      select: {
        id: true,
        name: true,
        slug: true,
        city: true,
        province: true,
        bannerUrl: true,
        createdAt: true,
        adPlacements: {
          where: {
            status: "ACTIVE",
            startDate: { lte: now },
            endDate: { gte: now },
            type: { in: ["FEATURED", "HOMEPAGE"] },
          },
          select: { id: true },
          take: 1,
        },
      },
      orderBy: { createdAt: "desc" },
      // Extra rows cover agencies whose banner column is blank or whitespace.
      take: Math.min(64, (skip + limit) * 3),
    });

    const banners: HomeAgencyBanner[] = [];
    for (const agency of rows) {
      const url = bannerUrl(agency.bannerUrl);
      if (!url) continue;
      banners.push({
        id: agency.id,
        name: agency.name,
        slug: agency.slug,
        city: agency.city,
        province: agency.province,
        bannerUrl: url,
        featured: (agency.adPlacements?.length ?? 0) > 0,
        createdAt: agency.createdAt,
      });
    }
    return orderAgencyBanners(banners).slice(skip, skip + limit);
  },
  ["homepage-agency-banners-v1"],
  { revalidate: 60, tags: ["home-page"] },
);

export async function getHomepageAgencyBanners(options?: {
  limit?: number;
  skip?: number;
}): Promise<HomeAgencyBanner[]> {
  const limit = Math.max(0, Math.min(options?.limit ?? HOME_BANNER_LIMIT, 24));
  const skip = Math.max(0, options?.skip ?? 0);
  return getCachedHomepageAgencyBanners(limit, skip);
}

function ageFrom(dateOfBirth: Date | null, now: Date): number | null {
  if (!dateOfBirth) return null;
  const birthday = new Date(dateOfBirth);
  let age = now.getFullYear() - birthday.getFullYear();
  const monthDiff = now.getMonth() - birthday.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && now.getDate() < birthday.getDate()))
    age -= 1;
  return age >= 18 && age <= 80 ? age : null;
}

export type HomeMaidRecord = {
  id: string;
  reference: string;
  fullName: string | null;
  nationality: string;
  age: number | null;
  dateOfBirth: Date | null;
  placementType: string;
  photoUrl: string | null;
  photoUrls: string[];
  photoThumbnailUrls: string[];
  photoPortraitUrls: string[];
  createdAt: Date;
  agency: {
    name: string;
    slug: string;
    adPlacements: { id: string }[];
  } | null;
};

export function toHomeMaid(maid: HomeMaidRecord, now: Date): HomeMaid {
  // Legacy `/uploads/...` paths are skipped so a card never renders a broken
  // image; it shows the maid's initials instead. See lib/maid-photo.ts.
  const photo = maidPhotoUrl(maid);
  const featured = (maid.agency?.adPlacements?.length ?? 0) > 0;
  return {
    id: maid.id,
    reference: maid.reference,
    name: maid.fullName?.trim() || `Maid ${maid.reference}`,
    nationality: maid.nationality,
    age: maid.age ?? ageFrom(maid.dateOfBirth, now),
    placementType: maid.placementType,
    photoUrl: photo,
    postedAt: maid.createdAt,
    postedLabel: postedLabel(maid.createdAt, now),
    tag: maidTag(maid.createdAt, featured, now),
    agencyName: maid.agency?.name ?? null,
    agencySlug: maid.agency?.slug ?? null,
  };
}

/**
 * Latest maids for each homepage nationality.
 *
 * Eligibility is the same public visibility rule used by the agency profile
 * and the directory keyword search (`publishedMaidWhere`), narrowed to maids
 * whose agency is approved. Rows with no maids are omitted so an empty
 * nationality never leaves a blank band on the page.
 */
export async function getHomepageMaidRows(options?: {
  perRow?: number;
}): Promise<HomeMaidRow[]> {
  const perRow = Math.max(
    1,
    Math.min(options?.perRow ?? HOME_MAID_ROW_SIZE, 12),
  );
  const now = new Date();
  const visibility = sampleAgencyVisibilityWhere();
  const agencyWhere: Prisma.AgencyWhereInput = {
    status: "APPROVED",
    ...(visibility ? { AND: [visibility] } : {}),
  };

  // Queried one nationality at a time: Hyperdrive limits how many connections a
  // single Worker request may open, and four parallel queries plus the banner
  // query was enough to exhaust it and hang the landing page.
  const rows: HomeMaidRow[] = [];
  for (const nationality of HOME_MAID_NATIONALITIES) {
    const maids = await prisma.maid.findMany({
      where: {
        ...publishedMaidWhere(),
        nationality: { contains: nationality, mode: "insensitive" },
        agency: agencyWhere,
      },
      select: {
        id: true,
        reference: true,
        fullName: true,
        nationality: true,
        age: true,
        dateOfBirth: true,
        placementType: true,
        photoUrl: true,
        photoUrls: true,
        photoThumbnailUrls: true,
        photoPortraitUrls: true,
        createdAt: true,
        agency: {
          select: {
            name: true,
            slug: true,
            adPlacements: {
              where: {
                status: "ACTIVE",
                startDate: { lte: now },
                endDate: { gte: now },
                type: {
                  in: ["FEATURED", "HOMEPAGE", "SEARCH", "CATEGORY_TOP"],
                },
              },
              select: { id: true },
              take: 1,
            },
          },
        },
      },
      orderBy: { createdAt: "desc" },
      take: perRow,
    });

    const row: HomeMaidRow = {
      nationality,
      title: `${nationality} maids`,
      moreLabel: `more ${nationality.toLowerCase()} maids`,
      moreHref: `/agencies?nationality=${encodeURIComponent(nationality)}`,
      maids: maids.map((maid) =>
        toHomeMaid(maid as unknown as HomeMaidRecord, now),
      ),
    };
    rows.push(row);
  }

  return rows.filter((row) => row.maids.length > 0);
}

/**
 * An agency shown in the homepage "Featured maid agencies" band.
 *
 * Unlike `HomeAgencyBanner` this does not require paid banner artwork: a real
 * agency that publishes maid profiles is featured on the strength of its own
 * inventory. Paid placements still sort first, so a subscriber keeps the top
 * slot once they upload artwork.
 */
export type FeaturedAgency = {
  id: string;
  name: string;
  slug: string;
  city: string;
  province: string;
  /** Agency-uploaded artwork, when there is any. */
  bannerUrl: string | null;
  verifiedBadge: boolean;
  /** Published (publicly visible) maid profiles owned by the agency. */
  maidCount: number;
  /** True when the agency holds an active paid plan or ad placement. */
  featured: boolean;
};

/** Cards shown in the homepage featured-agency band. */
export const HOME_FEATURED_AGENCY_LIMIT = 4;

/** Paid, verified, then largest inventory. */
function orderFeaturedAgencies(agencies: FeaturedAgency[]): FeaturedAgency[] {
  return [...agencies].sort(
    (left, right) =>
      Number(right.featured) - Number(left.featured) ||
      Number(right.verifiedBadge) - Number(left.verifiedBadge) ||
      right.maidCount - left.maidCount ||
      left.name.localeCompare(right.name),
  );
}

/**
 * Approved agencies that currently publish maid profiles.
 *
 * This is the real-data source for the homepage featured band: it never invents
 * an entry and it never needs a payment record, so an agency with a migrated
 * inventory (At The Agency and its 172 profiles) is featured even when it has no
 * banner artwork yet. When artwork exists the tile renders it; otherwise the
 * caller renders the agency's own name, location and profile count.
 */
export async function getFeaturedAgencies(options?: {
  limit?: number;
}): Promise<FeaturedAgency[]> {
  const limit = Math.max(
    1,
    Math.min(options?.limit ?? HOME_FEATURED_AGENCY_LIMIT, 12),
  );
  const now = new Date();
  const visibility = sampleAgencyVisibilityWhere();
  const published = publishedMaidWhere();
  const rows = await prisma.agency.findMany({
    where: {
      status: "APPROVED",
      maids: { some: published },
      ...(visibility ? { AND: [visibility] } : {}),
    },
    select: {
      id: true,
      name: true,
      slug: true,
      city: true,
      province: true,
      bannerUrl: true,
      verifiedBadge: true,
      _count: { select: { maids: { where: published } } },
      subscriptions: {
        where: {
          status: "ACTIVE",
          startDate: { lte: now },
          OR: [{ endDate: null }, { endDate: { gte: now } }],
          payments: { some: { status: "PAID" } },
        },
        select: { id: true },
        take: 1,
      },
      adPlacements: {
        where: {
          status: "ACTIVE",
          startDate: { lte: now },
          endDate: { gte: now },
        },
        select: { id: true },
        take: 1,
      },
    },
    orderBy: { maids: { _count: "desc" } },
    take: 12,
  });

  const agencies: FeaturedAgency[] = rows.map((agency) => ({
    id: agency.id,
    name: agency.name,
    slug: agency.slug,
    city: agency.city,
    province: agency.province,
    bannerUrl: bannerUrl(agency.bannerUrl),
    verifiedBadge: agency.verifiedBadge,
    maidCount: agency._count.maids,
    featured: agency.subscriptions.length > 0 || agency.adPlacements.length > 0,
  }));

  return orderFeaturedAgencies(agencies).slice(0, limit);
}

/**
 * Everything the landing page needs, in one call. Banner fetching pulls a few
 * extra rows so the sidebar can show different agencies from the main grid.
 */
const getCachedHomePageData = unstable_cache(
  async (bannerLimit: number, sidebarLimit: number, perRow: number) => {
    const [banners, maidRows, featuredAgencies] = await Promise.all([
      getHomepageAgencyBanners({ limit: bannerLimit + sidebarLimit }),
      getHomepageMaidRows({ perRow }),
      getFeaturedAgencies(),
    ]);

    return {
      banners: banners.slice(0, bannerLimit),
      sidebarBanners: banners.slice(bannerLimit, bannerLimit + sidebarLimit),
      maidRows,
      featuredAgencies,
    };
  },
  ["home-page-data-v1"],
  { revalidate: 60, tags: ["home-page"] },
);

export async function getHomePageData(options?: {
  bannerLimit?: number;
  sidebarLimit?: number;
  perRow?: number;
}) {
  const bannerLimit = Math.max(
    0,
    Math.min(options?.bannerLimit ?? HOME_BANNER_LIMIT, HOME_BANNER_LIMIT),
  );
  const sidebarLimit = Math.max(0, Math.min(options?.sidebarLimit ?? 4, 8));
  const perRow = Math.max(
    1,
    Math.min(options?.perRow ?? HOME_MAID_ROW_SIZE, 12),
  );

  return getCachedHomePageData(bannerLimit, sidebarLimit, perRow);
}
