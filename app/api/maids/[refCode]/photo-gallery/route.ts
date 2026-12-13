import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getMaid, upsertMaid } from "@/lib/agency-admin-port-store";

export const runtime = "nodejs";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ refCode: string }> },
) {
  const session = await auth();
  if (!session?.user || session.user.role !== "AGENCY")
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { refCode } = await params;
  const maid = getMaid(refCode);
  if (!maid) return NextResponse.json({ error: "Maid not found" }, { status: 404 });
  return NextResponse.json({ maid });
}

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ refCode: string }> },
) {
  const session = await auth();
  if (!session?.user || session.user.role !== "AGENCY")
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { refCode } = await params;
  const data = (await request.json().catch(() => null)) as { photoDataUrls?: string[] } | null;
  const photos = Array.isArray(data?.photoDataUrls)
    ? data.photoDataUrls.filter((photo) => typeof photo === "string" && photo.trim().length > 0)
    : [];
  const maid = upsertMaid(refCode, {
    photoDataUrls: photos,
    photoDataUrl: photos[0] ?? "",
    hasPhoto: photos.length > 0,
  });
  return NextResponse.json({ maid });
}