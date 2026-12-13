import { NextResponse } from "next/server";
import { auth } from "@/auth";
import {
  createEmployer,
  deleteEmployers,
  resolveAgencyId,
} from "@/lib/employerStore";

export const runtime = "nodejs";

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user || session.user.role !== "AGENCY")
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const agencyId = await resolveAgencyId(session.user.id);
  if (!agencyId)
    return NextResponse.json({ error: "Agency not found." }, { status: 404 });

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ error: "Invalid request" }, { status: 400 });

  const employer = await createEmployer(agencyId, {
    maid: asRecord(body.maid),
    agency: asRecord(body.agency),
    employer: asRecord(body.employer),
    spouse: asRecord(body.spouse),
    familyMembers: Array.isArray(body.familyMembers)
      ? (body.familyMembers as Array<Record<string, unknown>>)
      : [],
    notificationDate: asRecord(body.notificationDate),
    documents: Array.isArray(body.documents)
      ? (body.documents as Array<{ category?: string; fileUrl?: string; fileName?: string }>)
      : [],
  });

  return NextResponse.json({ employer }, { status: 201 });
}

export async function DELETE(request: Request) {
  const session = await auth();
  if (!session?.user || session.user.role !== "AGENCY")
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const agencyId = await resolveAgencyId(session.user.id);
  if (!agencyId)
    return NextResponse.json({ error: "Agency not found." }, { status: 404 });

  const body = (await request.json().catch(() => ({}))) as { refCodes?: string[] };
  await deleteEmployers(agencyId, Array.isArray(body.refCodes) ? body.refCodes : []);
  return NextResponse.json({ ok: true });
}