import { NextResponse } from "next/server";
import { auth } from "@/auth";
import {
  employerCounts,
  listEmployers,
  resolveAgencyId,
} from "@/lib/employerStore";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const session = await auth();
  if (!session?.user || session.user.role !== "AGENCY")
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const agencyId = await resolveAgencyId(session.user.id);
  if (!agencyId)
    return NextResponse.json({ error: "Agency not found." }, { status: 404 });

  const url = new URL(request.url);
  const page = Number(url.searchParams.get("page") ?? "1") || 1;
  const pageSize = Number(url.searchParams.get("pageSize") ?? "20") || 20;
  const search = (url.searchParams.get("search") ?? "").trim().toLowerCase();

  let records = await listEmployers(agencyId);
  if (search) {
    records = records.filter((record) => JSON.stringify(record).toLowerCase().includes(search));
  }

  const total = records.length;
  const start = (page - 1) * pageSize;
  const employers = records.slice(start, start + pageSize);

  return NextResponse.json(
    { employers, total, counts: await employerCounts(agencyId) },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}