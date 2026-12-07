import PDFDocument from "pdfkit";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { publishedMaidWhere } from "@/lib/maids";
import {
  readEmploymentHistory,
  readLanguageSkills,
  readPreferences,
  readWorkAreas,
} from "@/lib/maid-profile";

export const runtime = "nodejs";

function value(label: string, text: string | null | undefined): string {
  return text?.trim() ? `${label}: ${text}` : `${label}: —`;
}

/**
 * Downloads a maid's biodata as an A4 PDF. The biodata contains private
 * fields, so this route requires a signed-in session (any role).
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth();
  if (!session?.user?.id)
    return Response.json({ error: "Sign in to download biodata." }, { status: 401 });

  const { id } = await params;
  const maid = await prisma.maid.findFirst({
    where: { id, ...publishedMaidWhere() },
  });
  if (!maid)
    return Response.json({ error: "Maid not found." }, { status: 404 });

  const languages = readLanguageSkills(maid.languageSkills);
  const workAreas = readWorkAreas(maid.workAreas);
  const employment = readEmploymentHistory(maid.employmentHistory);
  const preferences = readPreferences(maid.preferences);
  const name = maid.fullName?.trim() || `Maid ${maid.reference}`;
  const age = maid.age ?? undefined;

  const document = new PDFDocument({
    size: "A4",
    margin: 48,
    info: { Title: `${name} — biodata` },
  });
  const chunks: Buffer[] = [];
  document.on("data", (chunk: Buffer) => chunks.push(chunk));
  const completed = new Promise<Buffer>((resolve, reject) => {
    document.on("end", () => resolve(Buffer.concat(chunks)));
    document.on("error", reject);
  });

  document.fontSize(20).text("Maid biodata", { continued: false });
  document.moveDown().fontSize(16).text(name);
  document.fontSize(10).text(`Reference ${maid.reference}`);

  document.moveDown().fontSize(12).text("Personal details");
  document.fontSize(10);
  document.text(value("Nationality", maid.nationality));
  document.text(value("Type", maid.placementType));
  document.text(value("Age", age ? String(age) : null));
  document.text(value("Date of birth", maid.dateOfBirth?.toISOString().slice(0, 10)));
  document.text(value("Place of birth", maid.placeOfBirth));
  document.text(
    maid.heightCm ? `Height: ${maid.heightCm} cm` : "Height: —",
  );
  document.text(maid.weightKg ? `Weight: ${maid.weightKg} kg` : "Weight: —");
  document.text(value("Religion", maid.religion));
  document.text(value("Marital status", maid.maritalStatus));
  document.text(value("Education", maid.educationLevel));
  document.text(
    `Children: ${maid.childrenCount ?? 0} · Siblings: ${maid.siblingsCount ?? 0}`,
  );
  document.text(
    `Off-days per month: ${maid.offDaysPerMonth ?? "—"}`,
  );

  document.moveDown().fontSize(12).text("Languages");
  document.fontSize(10);
  for (const [language, level] of Object.entries(languages)) {
    if (level) document.text(`${language}: ${level}`);
  }

  document.moveDown().fontSize(12).text("Skills");
  document.fontSize(10);
  for (const [skill, area] of Object.entries(workAreas)) {
    const bits = [
      area.willing ? "Willing" : "",
      area.rating ? `${area.rating}/5` : "",
      area.note,
    ].filter(Boolean);
    document.text(`${skill}${bits.length ? ` — ${bits.join(", ")}` : ""}`);
  }

  document.moveDown().fontSize(12).text("Employment record");
  document.fontSize(10);
  if (employment.length === 0) document.text("No employment history.");
  for (const entry of employment) {
    document.text(
      `${entry.from || "—"} – ${entry.to || "—"} · ${entry.country || "—"}`,
    );
    if (entry.duties) document.text(entry.duties);
  }

  document.moveDown().fontSize(12).text("Other information");
  document.fontSize(10);
  const other = Object.entries(preferences.otherInformation).filter(
    ([, flag]) => flag,
  );
  if (other.length === 0) document.text("None recorded.");
  for (const [key] of other) document.text(key);

  if (maid.introduction) {
    document.moveDown().fontSize(12).text("Introduction");
    document.fontSize(10).text(maid.introduction);
  }

  document.end();
  const pdf = await completed;
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename=maid-${maid.reference.replace(/[^a-z0-9-]/gi, "-")}-biodata.pdf`,
      "Cache-Control": "private, no-store",
    },
  });
}