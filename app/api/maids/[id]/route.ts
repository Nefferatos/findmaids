import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { toAgencyMaid } from "@/lib/maid-profile";
import { toMaidSearchResult } from "@/lib/maidSearchResult";
import { upsertMaid } from "@/lib/agency-admin-port-store";

export const runtime = "nodejs";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth();
  if (!session?.user || session.user.role !== "AGENCY")
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const agency = await prisma.agency.findUnique({
    where: { ownerId: session.user.id },
    select: { id: true },
  });
  if (!agency)
    return NextResponse.json({ error: "Agency not found." }, { status: 404 });
  const { id } = await params;
  const maid = await prisma.maid.findFirst({
    where: { agencyId: agency.id, reference: id },
  });
  if (!maid)
    return NextResponse.json({ error: "Maid not found" }, { status: 404 });
  return NextResponse.json({ maid: toMaidSearchResult(toAgencyMaid(maid)) });
}

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth();
  if (!session?.user || session.user.role !== "AGENCY")
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const data = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const maid = upsertMaid(id, data ?? {});
  return NextResponse.json({ maid });
}