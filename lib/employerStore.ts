import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/lib/generated/prisma/client";

/**
 * Prisma-backed replacement for the in-memory employer stub in
 * `lib/agency-admin-port-store.ts`. Employment contract records and their
 * uploaded documents are persisted so they survive server restarts and work in
 * the deployed Worker. Every function is scoped to a single agency.
 */

export type EmployerDocumentRef = {
  category?: string;
  fileUrl?: string;
  fileName?: string;
};

export type EmployerRecordInput = {
  maid: Record<string, unknown>;
  agency: Record<string, unknown>;
  employer: Record<string, unknown>;
  spouse: Record<string, unknown>;
  familyMembers: Array<Record<string, unknown>>;
  notificationDate: Record<string, unknown>;
  documents?: EmployerDocumentRef[];
};

export type StoredEmployerFile = {
  name: string;
  category: string;
  mimeType: string;
  bytes: Uint8Array<ArrayBuffer>;
};

function toJson(value: unknown): Prisma.InputJsonValue {
  if (value === undefined || value === null) return {};
  if (typeof value === "object") return value as Prisma.InputJsonValue;
  return { value: value as string };
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

const newRefCode = () =>
  `C${Date.now().toString(36).toUpperCase()}${Math.random()
    .toString(36)
    .slice(2, 8)
    .toUpperCase()}`;

/** Resolve the signed-in owner's agency id, or null when they have none. */
export async function resolveAgencyId(ownerId: string): Promise<string | null> {
  const agency = await prisma.agency.findUnique({
    where: { ownerId },
    select: { id: true },
  });
  return agency?.id ?? null;
}

export function listEmployers(agencyId: string) {
  return prisma.employer.findMany({
    where: { agencyId },
    orderBy: { createdAt: "desc" },
  });
}

export function getEmployer(agencyId: string, refCode: string) {
  return prisma.employer.findFirst({ where: { agencyId, refCode } });
}

export function createEmployer(agencyId: string, input: EmployerRecordInput) {
  return prisma.employer.create({
    data: {
      agencyId,
      refCode: newRefCode(),
      maid: toJson(input.maid),
      agency: toJson(input.agency),
      employer: toJson(input.employer),
      spouse: toJson(input.spouse),
      familyMembers: toJson(input.familyMembers),
      notificationDate: toJson(input.notificationDate),
      documents: toJson(input.documents ?? []),
    },
  });
}

export async function deleteEmployers(agencyId: string, refCodes: string[]) {
  if (refCodes.length === 0) return 0;
  const result = await prisma.employer.deleteMany({
    where: { agencyId, refCode: { in: refCodes } },
  });
  return result.count;
}

export async function employerCounts(agencyId: string) {
  const employers = await prisma.employer.findMany({
    where: { agencyId },
    select: { maid: true, spouse: true },
  });
  let spouses = 0;
  let maids = 0;
  for (const record of employers) {
    const spouse = asRecord(record.spouse);
    const maid = asRecord(record.maid);
    if (String(spouse.name ?? "").trim()) spouses += 1;
    if (String(maid.name ?? maid.fullName ?? "").trim()) maids += 1;
  }
  return { total: employers.length, employers: employers.length, spouses, maids };
}

export async function storeEmployerFile(
  agencyId: string,
  file: StoredEmployerFile,
): Promise<string> {
  const storageKey = `storage://${crypto.randomUUID()}`;
  await prisma.employerDocument.create({
    data: {
      agencyId,
      storageKey,
      category: file.category,
      fileName: file.name,
      mimeType: file.mimeType,
      bytes: file.bytes,
    },
  });
  return storageKey;
}

export function getEmployerFile(agencyId: string, ref: string) {
  return prisma.employerDocument.findFirst({
    where: { agencyId, storageKey: ref },
  });
}