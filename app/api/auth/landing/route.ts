import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { landingForRole } from "@/lib/permissions";

/**
 * Resolves the post-login destination for the current session. The login form
 * calls this after a successful credential sign-in so ADMIN, STAFF, AGENCY and
 * employer accounts each continue to their own area instead of the homepage.
 */
export async function GET() {
  const session = await auth();
  let path = landingForRole(session?.user?.role);
  if (session?.user?.role === "AGENCY" && session.user.id) {
    const agency = await prisma.agency.findUnique({
      where: { ownerId: session.user.id },
      select: { id: true },
    });
    if (!agency) path = "/agency/onboarding";
  }
  return NextResponse.json(
    { path },
    { headers: { "Cache-Control": "no-store" } },
  );
}
