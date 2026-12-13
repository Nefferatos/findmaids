import { auth } from "@/auth";
import { getEmployerFile, resolveAgencyId } from "@/lib/employerStore";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const session = await auth();
  if (!session?.user || session.user.role !== "AGENCY")
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  const agencyId = await resolveAgencyId(session.user.id);
  if (!agencyId)
    return new Response(JSON.stringify({ error: "Agency not found." }), {
      status: 404,
      headers: { "Content-Type": "application/json" },
    });

  const url = new URL(request.url);
  const ref = url.searchParams.get("ref") ?? "";
  const file = await getEmployerFile(agencyId, ref);
  if (!file)
    return new Response(JSON.stringify({ error: "File not found" }), {
      status: 404,
      headers: { "Content-Type": "application/json" },
    });

  return new Response(new Uint8Array(file.bytes), {
    headers: {
      "Content-Type": file.mimeType || "application/octet-stream",
      "Content-Disposition": `inline; filename="${file.fileName.replace(/[^a-zA-Z0-9._-]/g, "_")}"`,
      "Cache-Control": "private, no-store",
    },
  });
}