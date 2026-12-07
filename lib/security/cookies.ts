/**
 * Reads a single cookie from a `Request`.
 *
 * Route handlers and Auth.js providers receive a plain `Request`, where
 * `next/headers` cookies() is not always in scope, so the header is parsed
 * directly. Values are decoded because Auth.js-style cookies may be encoded.
 */
export function readCookie(request: Request, name: string): string | null {
  const header = request.headers.get("cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const separator = part.indexOf("=");
    if (separator < 0) continue;
    if (part.slice(0, separator).trim() !== name) continue;
    const value = part.slice(separator + 1).trim();
    try {
      return decodeURIComponent(value);
    } catch {
      return value;
    }
  }
  return null;
}
