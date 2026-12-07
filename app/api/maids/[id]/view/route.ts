import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkRateLimit } from "@/lib/rate-limit";
import { clientIp } from "@/lib/security/client-ip";

/**
 * Increments a maid profile's public view counter. Rate-limited per IP+maid so
 * repeated views in the same hour are not inflated; best-effort only.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const ip = clientIp(request);
  if (!(await checkRateLimit(`maid-view:${ip}:${id}`, 1, 3600)).allowed)
    return NextResponse.json({ ok: false }, { status: 429 });
  try {
    await prisma.maid.update({
      where: { id },
      data: { viewCount: { increment: 1 } },
    });
  } catch {
    return NextResponse.json({ ok: false }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}