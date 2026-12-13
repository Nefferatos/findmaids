import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { upsertMaid } from "@/lib/agency-admin-port-store";

export const runtime = "nodejs";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ refCode: string }> },
) {
  const session = await auth();
  if (!session?.user || session.user.role !== "AGENCY")
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { refCode } = await params;
  const data = (await request.json().catch(() => null)) as { videoDataUrl?: string } | null;
  const maid = upsertMaid(refCode, {
    videoDataUrl: data?.videoDataUrl ?? "",
    hasVideo: Boolean(data?.videoDataUrl && String(data.videoDataUrl).trim()),
  });
  return NextResponse.json({ maid });
}