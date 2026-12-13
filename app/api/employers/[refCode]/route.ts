import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getEmployer, resolveAgencyId } from "@/lib/employerStore";

export const runtime = "nodejs";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ refCode: string }> },
) {
  const session = await auth();
  if (!session?.user || session.user.role !== "AGENCY")
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const agencyId = await resolveAgencyId(session.user.id);
  if (!agencyId)
    return NextResponse.json({ error: "Agency not found." }, { status: 404 });
  const { refCode } = await params;
  const employer = await getEmployer(agencyId, refCode);
  if (!employer) return NextResponse.json({ error: "Employer not found" }, { status: 404 });
  return NextResponse.json({ employer });
}