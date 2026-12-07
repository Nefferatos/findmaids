import type { Prisma } from "@/lib/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { publishedMaidWhere } from "@/lib/maids";
import { sampleAgencyVisibilityWhere } from "@/lib/sample-data";
import { maidPhotoUrl } from "@/lib/maid-photo";
import { postedLabel } from "@/lib/home";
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

/** Cards shown in the "Similar maids" band on a profile page. */
export const SIMILAR_MAID_LIMIT = 8;

const OFF_DAY_COMPENSATION_KEY =
  "Willing to work on off-days with compensation?";

export type SimilarMaid = {
  id: string;
  reference: string;
  name: string;
  nationality: string;
  age: number | null;
  placementType: string;
  photoUrl: string | null;
  postedLabel: string;
  tag: "Featured" | "New" | null;
  agencyName: string | null;
  agencySlug: string | null;
  salary: number | null;
  salaryOnEnquiry: boolean;
  offDayPay: boolean;
};

export type MaidDetailAgency = {
  id: string;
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
  verifiedBadge: boolean;
};

export type MaidDetail = {
  authenticated: boolean;
  id: string;
  reference: string;
  name: string;
  nationality: string;
  nationalityLabel: string;
  age: number | null;
  placementType: string;
  religion: string | null;
  maritalStatus: string | null;
  educationLevel: string | null;
  languageSkills: MaidLanguageSkills;
  expectedSalary: number | null;
  monthlySalary: number | null;
  salary: number | null;
  status: string;
  photoUrl: string | null;
  viewCount: number;
  createdAt: Date;
  updatedAt: Date;
  otherInformation: Record<string, boolean>;
  workAreas: MaidWorkAreas;
  employmentHistory: MaidEmployment[];
  offDayPay: boolean;
  dateOfBirth?: Date | null;
  placeOfBirth?: string | null;
  heightCm?: number | null;
  weightKg?: number | null;
  childrenCount?: number | null;
  siblingsCount?: number | null;
  offDaysPerMonth?: number | null;
  introduction?: string | null;
  agency: MaidDetailAgency;
  agencyMaidCount: number;
  similarMaids: SimilarMaid[];
};

export function nationalityFlag(nationality: string): string {
  const value = nationality.toLowerCase();
  if (value.includes("filipin")) return "🇵🇭";
  if (value.includes("indones")) return "🇮🇩";
  if (value.includes("myanm") || value.includes("burm")) return "🇲🇲";
  if (value.includes("indian") || value.includes("india")) return "🇮🇳";
  if (value.includes("sri lank")) return "🇱🇰";
  if (value.includes("cambod")) return "🇰🇭";
  if (value.includes("bangla")) return "🇧🇩";
  if (value.includes("nepal")) return "🇳🇵";
  return "";
}

export function shortNationality(nationality: string): string {
  return nationality.replace(/\s*maid$/i, "").trim();
}

function maidWhere(id: string) {
  const visibility = sampleAgencyVisibilityWhere();
  return {
    id,
    ...publishedMaidWhere(),
    agency: {
      status: "APPROVED" as const,
      ...(visibility ? { AND: [visibility] } : {}),
    },
  };
}

function ageOf(
  age: number | null,
  dateOfBirth: Date | null | undefined,
): number | null {
  return age ?? ageFromDateOfBirth(dateOfBirth);
}

/**
 * Everything the maid profile page needs in one round of reads. Private
 * columns are only selected when the visitor is authenticated, so an anonymous
 * request never loads DOB, place of birth, height/weight, children, siblings,
 * off-days or the full introduction into the page data (server-side, not CSS).
 */
export async function getMaidDetail(
  id: string,
  options: { authenticated: boolean },
): Promise<MaidDetail | null> {
  const { authenticated } = options;
  const select: Prisma.MaidSelect = {
    id: true,
    reference: true,
    fullName: true,
    nationality: true,
    age: true,
    placementType: true,
    religion: true,
    maritalStatus: true,
    educationLevel: true,
    languageSkills: true,
    languages: true,
    expectedSalary: true,
    monthlySalary: true,
    presentSalary: true,
    status: true,
    photoUrl: true,
    photoPortraitUrls: true,
    photoUrls: true,
    photoThumbnailUrls: true,
    preferences: true,
    workAreas: true,
    employmentHistory: true,
    createdAt: true,
    updatedAt: true,
    viewCount: true,
    dateOfBirth: authenticated,
    placeOfBirth: authenticated,
    heightCm: authenticated,
    weightKg: authenticated,
    childrenCount: authenticated,
    siblingsCount: authenticated,
    offDaysPerMonth: authenticated,
    introduction: authenticated,
    agency: {
      select: {
        id: true,
        name: true,
        slug: true,
        logoUrl: true,
        licenseNumber: true,
        contactPerson: true,
        phone: true,
        address: true,
        city: true,
        province: true,
        description: true,
        verifiedBadge: true,
      },
    },
  };

  const [maid, similarRows] = await Promise.all([
    prisma.maid.findFirst({ where: maidWhere(id), select }),
    prisma.maid.findMany({
      where: {
        ...publishedMaidWhere(),
        id: { not: id },
        agency: {
          status: "APPROVED",
          ...(sampleAgencyVisibilityWhere()
            ? { AND: [sampleAgencyVisibilityWhere()] }
            : {}),
        },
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
        photoPortraitUrls: true,
        photoUrls: true,
        photoThumbnailUrls: true,
        createdAt: true,
        expectedSalary: true,
        monthlySalary: true,
        preferences: true,
        agency: {
          select: {
            name: true,
            slug: true,
            adPlacements: {
              where: { status: "ACTIVE" },
              select: { id: true },
              take: 1,
            },
          },
        },
      },
      orderBy: { createdAt: "desc" },
      take: SIMILAR_MAID_LIMIT,
    }),
    ]);

  if (!maid || !maid.agency) return null;

  const agencyMaidCount = await prisma.maid.count({
    where: { agencyId: maid.agencyId, ...publishedMaidWhere() },
  });

  const photo = maidPhotoUrl(maid);
  const preferences = readPreferences(maid.preferences);
  const workAreas = readWorkAreas(maid.workAreas);
  const employmentHistory = readEmploymentHistory(maid.employmentHistory);
  const languageSkills = readLanguageSkills(maid.languageSkills);
  const otherInformation = Object.fromEntries(
    Object.entries(preferences.otherInformation).filter(([, value]) => value),
  );
  const offDayPay =
    preferences.otherInformation[OFF_DAY_COMPENSATION_KEY] === true;
  const name = maid.fullName?.trim() || `Maid ${maid.reference}`;
  const salary = maid.expectedSalary ?? maid.monthlySalary ?? null;
  const now = new Date();

  return {
    authenticated,
    id: maid.id,
    reference: maid.reference,
    name,
    nationality: maid.nationality,
    nationalityLabel: shortNationality(maid.nationality),
    age: ageOf(maid.age, authenticated ? maid.dateOfBirth : null),
    placementType: maid.placementType,
    religion: maid.religion,
    maritalStatus: maid.maritalStatus,
    educationLevel: maid.educationLevel,
    languageSkills,
    expectedSalary: maid.expectedSalary,
    monthlySalary: maid.monthlySalary,
    salary,
    status: maid.status,
    photoUrl: photo,
    viewCount: maid.viewCount,
    createdAt: maid.createdAt,
    updatedAt: maid.updatedAt,
    otherInformation,
    workAreas,
    employmentHistory,
    offDayPay,
    dateOfBirth: authenticated ? maid.dateOfBirth : undefined,
    placeOfBirth: authenticated ? maid.placeOfBirth : undefined,
    heightCm: authenticated ? maid.heightCm : undefined,
    weightKg: authenticated ? maid.weightKg : undefined,
    childrenCount: authenticated ? maid.childrenCount : undefined,
    siblingsCount: authenticated ? maid.siblingsCount : undefined,
    offDaysPerMonth: authenticated ? maid.offDaysPerMonth : undefined,
    introduction: authenticated ? maid.introduction : undefined,
    agency: {
      id: maid.agency.id,
      name: maid.agency.name,
      slug: maid.agency.slug,
      logoUrl: maid.agency.logoUrl,
      licenseNumber: maid.agency.licenseNumber,
      contactPerson: maid.agency.contactPerson,
      phone: maid.agency.phone,
      address: maid.agency.address,
      city: maid.agency.city,
      province: maid.agency.province,
      description: maid.agency.description,
      verifiedBadge: maid.agency.verifiedBadge,
    },
    agencyMaidCount,
    similarMaids: similarRows.map((row) => ({
      id: row.id,
      reference: row.reference,
      name: row.fullName?.trim() || `Maid ${row.reference}`,
      nationality: row.nationality,
      age: ageOf(row.age, row.dateOfBirth),
      placementType: row.placementType,
      photoUrl: maidPhotoUrl(row),
      postedLabel: postedLabel(row.createdAt, now),
      tag:
        (row.agency?.adPlacements?.length ?? 0) > 0
          ? "Featured"
          : now.getTime() - row.createdAt.getTime() < 14 * 86_400_000
            ? "New"
            : null,
      agencyName: row.agency?.name ?? null,
      agencySlug: row.agency?.slug ?? null,
      salary: row.expectedSalary ?? row.monthlySalary ?? null,
      salaryOnEnquiry: row.expectedSalary === null && row.monthlySalary === null,
      offDayPay: readPreferences(row.preferences).otherInformation[
        OFF_DAY_COMPENSATION_KEY
      ] === true,
    })),
  };
}