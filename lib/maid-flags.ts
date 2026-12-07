/**
 * Client-safe nationality helpers shared by server queries and client cards.
 * Kept free of Prisma so a client component can import it without pulling the
 * database adapter into the browser bundle.
 */

export function nationalityFlag(nationality: string): string {
  const value = nationality.toLowerCase();
  if (value.includes("filipin")) return "🇵🇭";
  if (value.includes("indones")) return "🇮🇩";
  if (value.includes("myanm") || value.includes("burm")) return "🇲🇲";
  if (value.includes("indian") || value.includes("india")) return "🇮🇳";
  if (value.includes("sri lank")) return "🇱🇰";
  if (value.includes("cambod")) return "🇰🇭";
  if (value.includes("bangla")) return "🇧🇩";
  if (value.includes("nepal")) return "🇳🇵";
  return "";
}

export function shortNationality(nationality: string): string {
  return nationality.replace(/\s*maid$/i, "").trim();
}