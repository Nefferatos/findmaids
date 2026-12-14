import { PrismaClient } from "@/lib/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import mockPrismaClient from "./prisma-mock";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

// The app keeps its tables in a dedicated schema so it can share a Supabase
// database with unrelated data. Hyperdrive connection strings cannot carry the
// `?schema=` parameter reliably, so it is normalised here.
const DEFAULT_SCHEMA = process.env.DATABASE_SCHEMA?.trim() || "findmaids";

function withSchema(connectionString: string) {
  try {
    const url = new URL(connectionString);
    if (!url.searchParams.has("schema"))
      url.searchParams.set("schema", DEFAULT_SCHEMA);
    // Raw SQL ($queryRaw in rate-limit/invoices) is sent unqualified, so the
    // session search_path has to point at the app schema as well.
    if (!url.searchParams.has("options"))
      url.searchParams.set("options", `-c search_path=${DEFAULT_SCHEMA}`);
    return url.toString();
  } catch {
    return connectionString;
  }
}

function isLocalhostDatabase(url: string): boolean {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    return host === "localhost" || host === "127.0.0.1" || host === "::1";
  } catch {
    return false;
  }
}

function createPrismaClient() {
  let connectionString: string | undefined;

  // Workers should use Hyperdrive's pooled connection. Local Next.js keeps using
  // DATABASE_URL, and the catch also covers static generation outside a Worker.
  try {
    const runtimeEnv = getCloudflareContext().env as unknown as {
      HYPERDRIVE?: { connectionString?: string };
    };
    const hyperdrive = runtimeEnv.HYPERDRIVE;
    connectionString = hyperdrive?.connectionString;
  } catch {
    // No Cloudflare request context is available in local Node.js or static builds.
  }

  connectionString ??= process.env.DATABASE_URL;
  // Display-only deployments and local display-only E2E runs set PRISMA_MOCK=true.
  // An empty DATABASE_URL is not reliable here because Windows shells delete
  // environment variables that are set to an empty string.
  if (process.env.PRISMA_MOCK === "true" || !connectionString) {
    // Use the in-memory mock client so the app can build and run without a database.
    return mockPrismaClient;
  }

  // During a Next.js production build (`next build`), there is no Cloudflare
  // request context and no Hyperdrive binding. If DATABASE_URL points at a
  // localhost address, no database is reachable at build time (the build machine
  // is not the developer's workstation). Fall back to the mock client so static
  // generation (sitemap, etc.) completes instead of failing on a refused
  // connection. Local `next dev` / `next start` are not affected: they run in a
  // different phase and keep using the real client when a local DB is running.
  if (
    process.env.NEXT_PHASE === "phase-production-build" &&
    connectionString &&
    isLocalhostDatabase(connectionString)
  ) {
    return mockPrismaClient;
  }

  return new PrismaClient({
    adapter: new PrismaPg(
      {
        connectionString: withSchema(connectionString),
        // Hyperdrive closes the socket when a request ends, so a connection must
        // never be reused *across* requests — but it can be reused across the few
        // queries of a single request, before the response finishes. The previous
        // `max: 1, maxUses: 1` forced every query to open a fresh connection, and
        // concurrent queries queued behind the one slot until pg-pool raised
        // "timeout exceeded when trying to connect" (10s) — the failure that
        // bounced signed-in users to /login. A small pool with limited reuse plus
        // a short idle timeout removes that queueing and the per-query handshake
        // churn, while `idleTimeoutMillis` still tears idle connections down
        // before the next request arrives.
        max: 3,
        maxUses: 5,
        idleTimeoutMillis: 1_000,
        connectionTimeoutMillis: 10_000,
        statement_timeout: 8_000,
        query_timeout: 8_000,
        allowExitOnIdle: true,
      },
      // Driver adapters ignore the `schema` query parameter, so pass it here.
      { schema: DEFAULT_SCHEMA },
    ),
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });
}

export const prisma = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
