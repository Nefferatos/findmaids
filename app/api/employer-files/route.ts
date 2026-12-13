import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { resolveAgencyId, storeEmployerFile } from "@/lib/employerStore";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user || session.user.role !== "AGENCY")
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const agencyId = await resolveAgencyId(session.user.id);
  if (!agencyId)
    return NextResponse.json({ error: "Agency not found." }, { status: 404 });

  const formData = await request.formData().catch(() => null);
  const file = formData?.get("file");
  const category = String(formData?.get("category") ?? "").trim() || "Document";

  if (!(file instanceof File) || file.size === 0)
    return NextResponse.json({ error: "Choose a file to upload" }, { status: 400 });

  const ref = await storeEmployerFile(agencyId, {
    name: file.name,
    category,
    mimeType: file.type || "application/octet-stream",
    bytes: new Uint8Array(await file.arrayBuffer()),
  });

  return NextResponse.json({ fileUrl: ref, fileName: file.name, category }, { status: 201 });
}