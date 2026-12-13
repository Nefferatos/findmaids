import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { createEmployer, resolveAgencyId } from "@/lib/employerStore";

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

  const body = (await request.json().catch(() => null)) as {
    contracts?: Array<Record<string, unknown>>;
  } | null;
  const drafts = Array.isArray(body?.contracts) ? body.contracts : [];

  const employers: Array<{ refCode?: string }> = [];
  for (const draft of drafts) {
    const employer = await createEmployer(agencyId, {
      maid: asRecord(draft.maid),
      agency: asRecord(draft.agency),
      employer: asRecord(draft.employer),
      spouse: asRecord(draft.spouse),
      familyMembers: Array.isArray(draft.familyMembers)
        ? (draft.familyMembers as Array<Record<string, unknown>>)
        : [],
      notificationDate: asRecord(draft.notificationDate),
      documents: [],
    });
    employers.push({ refCode: employer.refCode });
  }

  return NextResponse.json({ employers });
}