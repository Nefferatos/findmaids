import { NextResponse } from "next/server";
import { z } from "zod";
import type { Prisma } from "@/lib/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { checkRateLimit } from "@/lib/rate-limit";
import { clientIp } from "@/lib/security/client-ip";

const schema = z.object({
  email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()),
  filters: z.unknown().optional(),
  agencyId: z.string().min(1).optional().or(z.literal("")),
});

/** Saves a maid-search alert so the staff can email matching biodata later. */
export async function POST(request: Request) {
  const ip = clientIp(request);
  if (!(await checkRateLimit(`saved-search:${ip}`, 5, 3600)).allowed)
    return NextResponse.json(
      { error: "Too many requests. Try again later." },
      { status: 429 },
    );

  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return NextResponse.json(
      { error: "Enter a valid email address." },
      { status: 400 },
    );

  await prisma.savedSearch.create({
    data: {
      email: parsed.data.email,
      filters: (parsed.data.filters ?? {}) as Prisma.InputJsonValue,
      agencyId: parsed.data.agencyId || null,
    },
  });

  return NextResponse.json({ message: "Search alert saved." }, { status: 201 });
}