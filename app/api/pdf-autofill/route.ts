import { NextResponse } from "next/server";
import { auth } from "@/auth";

export const runtime = "nodejs";

/**
 * AI PDF/DOCX/image autofill stub. The source app forwards extracted documents
 * to a Groq/Make gateway here. That AI provider isn't wired into this project,
 * so the endpoint returns a clear "not configured" error and the client-side
 * autofill flows surface it as a toast instead of silently succeeding.
 */
export async function POST(_request: Request) {
  const session = await auth();
  if (!session?.user || session.user.role !== "AGENCY")
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  return NextResponse.json(
    { error: "PDF autofill is not configured in this environment yet." },
    { status: 501 },
  );
}