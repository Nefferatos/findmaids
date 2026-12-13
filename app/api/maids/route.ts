import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { toAgencyMaid } from "@/lib/maid-profile";
import { toMaidSearchResult } from "@/lib/maidSearchResult";
import { getMaid, upsertMaid } from "@/lib/agency-admin-port-store";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const session = await auth();
  if (!session?.user || session.user.role !== "AGENCY")
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const agency = await prisma.agency.findUnique({
    where: { ownerId: session.user.id },
    select: { id: true },
  });
  if (!agency)
    return NextResponse.json({ error: "Agency not found." }, { status: 404 });

  const url = new URL(request.url);
  const search = (url.searchParams.get("search") ?? "").trim().toLowerCase();
  const currentRefCode = url.searchParams.get("currentRefCode") ?? undefined;

  const maids = await prisma.maid.findMany({
    where: { agencyId: agency.id },
    orderBy: { createdAt: "desc" },
    take: 200,
  });

  // Maids already attached to one of this agency's contracts are blocked.
  const employers = await prisma.employer.findMany({
    where: { agencyId: agency.id },
    select: { refCode: true, maid: true, employer: true },
  });
  const assignedByRef = new Map<
    string,
    { refCode: string; employerName: string | null }
  >();
  for (const employer of employers) {
    const maid = (employer.maid ?? {}) as Record<string, unknown>;
    const ref = String(maid.referenceCode ?? "").trim();
    if (ref)
      assignedByRef.set(ref, {
        refCode: employer.refCode,
        employerName:
          String(((employer.employer ?? {}) as Record<string, unknown>).name ?? "").trim() ||
          null,
      });
  }

  let results = maids.map(
    (maid) => toMaidSearchResult(toAgencyMaid(maid)) as Record<string, unknown>,
  );

  for (const maid of results) {
    const assigned = assignedByRef.get(String(maid.referenceCode ?? ""));
    maid.isAssigned = Boolean(assigned && assigned.refCode !== currentRefCode);
    maid.assignedEmployerRefCode = assigned ? assigned.refCode : null;
    maid.assignedEmployerName = assigned ? assigned.employerName : null;
  }

  if (search) {
    results = results.filter(
      (maid) =>
        String(maid.fullName ?? "").toLowerCase().includes(search) ||
        String(maid.referenceCode ?? "").toLowerCase().includes(search),
    );
  }

  return NextResponse.json(
    { maids: results },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}

export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user || session.user.role !== "AGENCY")
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const data = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const refCode = String(data?.referenceCode ?? "").trim();
  if (!refCode)
    return NextResponse.json({ error: "Reference code is required" }, { status: 400 });

  const existing = getMaid(refCode);
  if (existing)
    return NextResponse.json(
      { error: "That reference is already used by another maid profile." },
      { status: 409 },
    );

  const maid = upsertMaid(refCode, data ?? {});
  return NextResponse.json({ maid }, { status: 201 });
}