import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";

const toggleSchema = z.object({ maidId: z.string().min(1) });

/**
 * Persists a signed-in user's shortlist (heart toggle). `maidId` is the only
 * input; the user is taken from the session so a visitor cannot favourite on
 * someone else's behalf.
 */
export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user?.id)
    return NextResponse.json(
      { error: "Sign in to shortlist maids." },
      { status: 401 },
    );

  const parsed = toggleSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return NextResponse.json({ error: "Invalid maid." }, { status: 400 });

  const maid = await prisma.maid.findFirst({
    where: { id: parsed.data.maidId, published: true },
    select: { id: true },
  });
  if (!maid)
    return NextResponse.json({ error: "Maid not found." }, { status: 404 });

  const existing = await prisma.shortlist.findUnique({
    where: { userId_maidId: { userId: session.user.id, maidId: maid.id } },
  });
  if (existing) {
    await prisma.shortlist.delete({ where: { id: existing.id } });
    return NextResponse.json({ shortlisted: false });
  }
  await prisma.shortlist.create({
    data: { userId: session.user.id, maidId: maid.id },
  });
  return NextResponse.json({ shortlisted: true });
}

/** Returns whether the current user has shortlisted a given maid. */
export async function GET(request: Request) {
  const session = await auth();
  const maidId = new URL(request.url).searchParams.get("maidId");
  if (!session?.user?.id || !maidId)
    return NextResponse.json({ shortlisted: false });

  const row = await prisma.shortlist.findUnique({
    where: { userId_maidId: { userId: session.user.id, maidId } },
  });
  return NextResponse.json({ shortlisted: Boolean(row) });
}