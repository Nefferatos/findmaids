// In-memory stub store for the ported agency-admin feature routes.
//
// The source app speaks to `/api/maids`, `/api/employers` and
// `/api/employer-files` with its own JSON shapes (MaidProfile, employer
// contract records). This module keeps those records in process memory so the
// ported front-end works end-to-end against the exact shapes, without coupling
// to the Prisma schema (which uses different column names). Replace with Prisma
// persistence when promoting these stubs to production.

export type ContractRecord = {
  refCode: string;
  createdAt: string;
  updatedAt: string;
  maid: Record<string, unknown>;
  agency: Record<string, unknown>;
  employer: Record<string, unknown>;
  spouse: Record<string, unknown>;
  familyMembers: Array<Record<string, unknown>>;
  notificationDate: Record<string, unknown>;
  documents: Array<{ category?: string; fileUrl?: string; fileName?: string }>;
};

export type StoredEmployerFile = {
  name: string;
  category: string;
  mimeType: string;
  bytes: Uint8Array;
};

const employers = new Map<string, ContractRecord>();
const maids = new Map<string, Record<string, unknown>>();
const employerFiles = new Map<string, StoredEmployerFile>();

let employerRefCounter = 0;
const nextEmployerRefCode = () => String(++employerRefCounter).padStart(5, "0");

const nowIso = () => new Date().toISOString();

// ── Employers ────────────────────────────────────────────────────────────────
export function listEmployers() {
  return Array.from(employers.values());
}

export function getEmployer(refCode: string) {
  return employers.get(refCode) ?? null;
}

export function createEmployer(
  record: Omit<ContractRecord, "refCode" | "createdAt" | "updatedAt">,
): ContractRecord {
  const refCode = nextEmployerRefCode();
  const now = nowIso();
  const created: ContractRecord = { ...record, refCode, createdAt: now, updatedAt: now };
  employers.set(refCode, created);
  return created;
}

export function deleteEmployers(refCodes: string[]) {
  for (const ref of refCodes) employers.delete(ref);
}

export function employerCounts() {
  let spouses = 0;
  let maidsCount = 0;
  for (const record of employers.values()) {
    const spouse = record.spouse as Record<string, unknown> | undefined;
    const maid = record.maid as Record<string, unknown> | undefined;
    if (spouse && String(spouse.name ?? "").trim()) spouses += 1;
    if (maid && String(maid.name ?? maid.fullName ?? "").trim()) maidsCount += 1;
  }
  return { total: employers.size, employers: employers.size, spouses, maids: maidsCount };
}

// ── Maids ────────────────────────────────────────────────────────────────────
export function listMaids() {
  return Array.from(maids.values());
}

export function getMaid(refCode: string) {
  return maids.get(refCode) ?? null;
}

export function upsertMaid(refCode: string, data: Record<string, unknown>): Record<string, unknown> {
  const existing = maids.get(refCode) ?? {};
  const merged: Record<string, unknown> = { ...existing, ...data, referenceCode: refCode };
  maids.set(refCode, merged);
  return merged;
}

// ── Employer files ───────────────────────────────────────────────────────────
export function storeEmployerFile(file: StoredEmployerFile): string {
  const ref = `storage://${crypto.randomUUID()}`;
  employerFiles.set(ref, file);
  return ref;
}

export function getEmployerFile(ref: string): StoredEmployerFile | null {
  return employerFiles.get(ref) ?? null;
}