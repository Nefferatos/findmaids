import type { AgencyMaid } from "@/lib/maid-profile";

/**
 * Maps a normalised `AgencyMaid` (Prisma row) into the `MaidSearchResult` shape
 * the employment-contract form's maid search/autofill consumes.
 */
export function toMaidSearchResult(maid: AgencyMaid) {
  const photoUrls = [...maid.photoUrls];
  const primary = maid.photoUrl || photoUrls[0] || "";
  return {
    id: maid.id,
    referenceCode: maid.reference,
    fullName: maid.fullName ?? "",
    nationality: maid.nationality,
    employmentHistory: maid.employmentHistory,
    introduction: {
      expectedSalary:
        maid.expectedSalary != null ? String(maid.expectedSalary) : "",
      publicIntro: maid.introduction ?? "",
      offdayCompensation: "",
    } as Record<string, unknown>,
    skillsPreferences: {
      offDaysPerMonth:
        maid.offDaysPerMonth != null ? String(maid.offDaysPerMonth) : "",
      ...maid.preferences,
    } as Record<string, unknown>,
    agencyContact: maid.agencyContact as Record<string, unknown>,
    photoDataUrl: primary,
    photoDataUrls: photoUrls,
  };
}