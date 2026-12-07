import { prisma } from "@/lib/prisma";
import { publishedMaidWhere } from "@/lib/maids";
import { sampleAgencyVisibilityWhere } from "@/lib/sample-data";
import { maidPhotoUrl } from "@/lib/maid-photo";
import { postedLabel } from "@/lib/home";
import { nationalityFlag, shortNationality } from "@/lib/maid-detail";
import { mergeMaidCounts } from "@/lib/agency-directory";
import {
  ageFromDateOfBirth,
  readEmploymentHistory,
  readLanguageSkills,
  readPreferences,
  readWorkAreas,
  type MaidEmployment,
  type MaidLanguageSkills,
  type MaidWorkAreas,
} from "@/lib/maid-profile";

export const AGENCY_MAID_PREVIEW_LIMIT = 12;

export type AgencyBranch = {
  name: string;
  address: string;
  phone: string;
  latitude: number | null;
  longitude: number | null;
  openingHours: string;
};

export type AgencyNationalityChip = {
  nationality: string;
  flag: string;
  count: number;
  href: string;
};

export type AgencyMaidPreview = {
  id: string;
  reference: string;
  name: string;
  nationality: string;
  nationalityLabel: string;
  flag: string;
  age: number | null;
  placementType: string;
  photoUrl: string | null;
  postedLabel: string;
  tag: "Featured" | "New" | null;
  salary: number | null;
  salaryOnEnquiry: boolean;
  offDayPay: boolean;
  religion: string | null;
  educationLevel: string | null;
  languages: string[];
  languageSkills: MaidLanguageSkills;
  workAreas: MaidWorkAreas;
  employment: MaidEmployment[];
  eatPork: boolean;
  handlePork: boolean;
  introduction: string | null;
};

export type AgencyDetail = {
  authenticated: boolean;
  id: string;
  name: string;
  slug: string;
  logoUrl: string | null;
  licenseNumber: string | null;
  phone: string;
  whatsapp: string | null;
  email: string;
  website: string | null;
  contactPerson: string | null;
  address: string;
  city: string;
  province: string;
  postalCode: string | null;
  latitude: number | null;
  longitude: number | null;
  openingHours: string | null;
  description: string;
  nationalitiesServed: string[];
  languages: string[];
  services: string[];
  verifiedBadge: boolean;
  featured: boolean;
  branches: AgencyBranch[];
  maidCount: number;
  nationalitiesCount: number;
  chips: AgencyNationalityChip[];
  maids: AgencyMaidPreview[];
};

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const BLOCK_LIST_RE =
  /<(script|style|iframe|object|embed|noscript)[^>]*>[\s\S]*?<\/\1>/gi;
const SAFE_TAG_RE =
  /<\/?(h[1-6]|p|ul|ol|li|b|strong|i|em|u|br|a)(\s[^>]*)?\/?>/i;

/** Sanitized, whitelist-only HTML for an agency's self-written description. */
export function agencyDescriptionHtml(input: string | null | undefined): string {
  const source = input ?? "";
  if (!/<[a-z][\s\S]*>/i.test(source)) {
    return source
      .split(/\r?\n/)
      .map(escapeHtml)
      .join("<br/>");
  }
  return source
    .replace(BLOCK_LIST_RE, "")
    .replace(/<[^>]+>/g, (tag) => {
      if (!SAFE_TAG_RE.test(tag)) return "";
      return tag
        .replace(
          /\s(on\w+|style|class|id|title|target|rel)\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi,
          "",
        )
        .replace(
          /\s+href\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/gi,
          (_m, _q, v1: string, v2: string, v3: string) => {
            const href = (v1 ?? v2 ?? v3 ?? "").trim();
            return /^(https?:\/\/|mailto:|tel:)/i.test(href)
              ? ` href="${href}"`
              : "";
          },
        );
    });
}

const text = (value: unknown): string =>
  typeof value === "string" ? value.trim() : "";

function readCoordinates(value: unknown): number | null {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/** Branches from JSON; falls back to a single "Main office" when empty. */
export function readBranches(
  value: unknown,
  fallback: {
    address: string;
    city: string;
    province: string;
    latitude: number | null;
    longitude: number | null;
    phone: string;
    openingHours: string;
  },
): AgencyBranch[] {
  const list = Array.isArray(value) ? value : [];
  const branches: AgencyBranch[] = list.slice(0, 20).map((raw) => {
    const row = (raw && typeof raw === "object" ? raw : {}) as Record<
      string,
      unknown
    >;
    const address = [
      text(row.address),
      text(row.city),
      text(row.province),
    ]
      .filter(Boolean)
      .join(", ");
    return {
      name: text(row.name) || "Office",
      address,
      phone: text(row.phone),
      latitude: readCoordinates(row.latitude),
      longitude: readCoordinates(row.longitude),
      openingHours: text(row.openingHours),
    };
  });
  if (branches.length > 0) return branches;

  const mainAddress = [
    fallback.address,
    fallback.city,
    fallback.province,
  ]
    .filter(Boolean)
    .join(", ");
  return [
    {
      name: "Main office",
      address: mainAddress,
      phone: fallback.phone,
      latitude: fallback.latitude,
      longitude: fallback.longitude,
      openingHours: fallback.openingHours,
    },
  ];
}

function cleanWebsite(value: string | null): string | null {
  if (!value) return null;
  try {
    const url = new URL(value.startsWith("http") ? value : `https://${value}`);
    return url.protocol === "https:" || url.protocol === "http:"
      ? url.toString()
      : null;
  } catch {
    return null;
  }
}

function ageOf(age: number | null, dateOfBirth: Date | null): number | null {
  return age ?? ageFromDateOfBirth(dateOfBirth);
}

/**
 * Everything the agency profile page needs in one request round. Maid preview
 * cards never carry private fields (DOB, family, full introduction, clear
 * photos); `introduction` is only selected for authenticated visitors.
 */
export async function getAgencyDetail(
  slug: string,
  options: { authenticated: boolean },
): Promise<AgencyDetail | null> {
  const { authenticated } = options;
  const now = new Date();
  const visibility = sampleAgencyVisibilityWhere();

  const agency = await prisma.agency.findFirst({
    where: {
      slug,
      status: "APPROVED",
      ...(visibility ? { AND: [visibility] } : {}),
    },
    select: {
      id: true,
      name: true,
      slug: true,
      logoUrl: true,
      licenseNumber: true,
      phone: true,
      whatsapp: true,
      email: true,
      website: true,
      contactPerson: true,
      address: true,
      city: true,
      province: true,
      postalCode: true,
      latitude: true,
      longitude: true,
      openingHours: true,
      branches: true,
      description: true,
      nationalitiesServed: true,
      languages: true,
      services: true,
      verifiedBadge: true,
      adPlacements: {
        where: {
          status: "ACTIVE",
          startDate: { lte: now },
          endDate: { gte: now },
          type: { in: ["FEATURED", "HOMEPAGE", "SEARCH", "CATEGORY_TOP"] },
        },
        select: { id: true },
        take: 1,
      },
    },
  });

  if (!agency) return null;

  const [counts, maids] = await Promise.all([
    prisma.maid.groupBy({
      by: ["nationality"],
      where: { agencyId: agency.id, ...publishedMaidWhere() },
      _count: { _all: true },
    }),
    prisma.maid.findMany({
      where: { agencyId: agency.id, ...publishedMaidWhere() },
      select: {
        id: true,
        reference: true,
        fullName: true,
        nationality: true,
        age: true,
        dateOfBirth: true,
        placementType: true,
        photoUrl: true,
        photoPortraitUrls: true,
        photoUrls: true,
        photoThumbnailUrls: true,
        createdAt: true,
        expectedSalary: true,
        monthlySalary: true,
        religion: true,
        educationLevel: true,
        languages: true,
        languageSkills: true,
        preferences: true,
        workAreas: true,
        employmentHistory: true,
        introduction: authenticated,
      },
      orderBy: { createdAt: "desc" },
      take: AGENCY_MAID_PREVIEW_LIMIT,
    }),
  ]);

  const maidCounts = counts
    .filter((entry) => entry.nationality && entry._count._all > 0)
    .map((entry) => ({
      nationality: entry.nationality,
      count: entry._count._all,
    }));
  const merged = mergeMaidCounts(maidCounts);
  const chips: AgencyNationalityChip[] = merged.map((entry) => ({
    nationality: entry.nationality,
    flag: nationalityFlag(entry.nationality),
    count: entry.count,
    href: `/agencies/${agency.slug}?nationality=${encodeURIComponent(entry.nationality)}`,
  }));

  const branches = readBranches(agency.branches, {
    address: agency.address,
    city: agency.city,
    province: agency.province,
    latitude: agency.latitude,
    longitude: agency.longitude,
    phone: agency.phone,
    openingHours: agency.openingHours ?? "",
  });

  const maidsPreview: AgencyMaidPreview[] = maids.map((maid) => {
    const preferences = readPreferences(maid.preferences);
    return {
      id: maid.id,
      reference: maid.reference,
      name: maid.fullName?.trim() || `Maid ${maid.reference}`,
      nationality: maid.nationality,
      nationalityLabel: shortNationality(maid.nationality),
      flag: nationalityFlag(maid.nationality),
      age: ageOf(maid.age, maid.dateOfBirth),
      placementType: maid.placementType,
      photoUrl: maidPhotoUrl(maid),
      postedLabel: postedLabel(maid.createdAt, now),
      tag:
        agency.adPlacements.length > 0
          ? "Featured"
          : now.getTime() - maid.createdAt.getTime() < 14 * 86_400_000
            ? "New"
            : null,
      salary: maid.expectedSalary ?? maid.monthlySalary ?? null,
      salaryOnEnquiry: maid.expectedSalary === null && maid.monthlySalary === null,
      offDayPay:
        preferences.otherInformation[
          "Willing to work on off-days with compensation?"
        ] === true,
      religion: maid.religion,
      educationLevel: maid.educationLevel,
      languages: maid.languages ?? [],
      languageSkills: readLanguageSkills(maid.languageSkills),
      workAreas: readWorkAreas(maid.workAreas),
      employment: readEmploymentHistory(maid.employmentHistory),
      eatPork: preferences.otherInformation["Able to eat pork?"] === true,
      handlePork: preferences.otherInformation["Able to handle pork?"] === true,
      introduction: authenticated ? (maid.introduction ?? null) : null,
    };
  });

  return {
    authenticated,
    id: agency.id,
    name: agency.name,
    slug: agency.slug,
    logoUrl: agency.logoUrl,
    licenseNumber: agency.licenseNumber,
    phone: agency.phone,
    whatsapp: agency.whatsapp,
    email: agency.email,
    website: cleanWebsite(agency.website),
    contactPerson: agency.contactPerson,
    address: agency.address,
    city: agency.city,
    province: agency.province,
    postalCode: agency.postalCode,
    latitude: agency.latitude,
    longitude: agency.longitude,
    openingHours: agency.openingHours,
    description: agency.description,
    nationalitiesServed: agency.nationalitiesServed,
    languages: agency.languages,
    services: agency.services,
    verifiedBadge: agency.verifiedBadge,
    featured: agency.adPlacements.length > 0,
    branches,
    maidCount: maidCounts.reduce((sum, entry) => sum + entry.count, 0),
    nationalitiesCount: chips.length,
    chips,
    maids: maidsPreview,
  };
}