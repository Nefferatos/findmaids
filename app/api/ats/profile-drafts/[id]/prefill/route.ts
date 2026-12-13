import { NextResponse } from "next/server";
import { auth } from "@/auth";

export const runtime = "nodejs";

/**
 * ATS applicant prefill stub. The ported AddMaid form uses this to prefill
 * applicant details from the recruitment pipeline. There is no ATS draft store
 * wired up yet, so it returns an empty profile; the form falls back to a blank
 * profile without erroring.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth();
  if (!session?.user || session.user.role !== "AGENCY")
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  await params;
  return NextResponse.json({ profile: null });
}