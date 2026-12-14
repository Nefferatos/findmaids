/**
 * Throwaway agency account used by `scripts/portal-check.ps1` to exercise the
 * live, authenticated agency portal and measure the intermittent-logout fix.
 *
 * This writes to the **production** database (via DIRECT_URL) and touches the
 * Supabase Auth admin API, so it is gated behind CONFIRM_PORTAL_CHECK=yes and is
 * self-cleaning. The account/agency use reserved markers that the live site
 * already hides from public listings (see lib/sample-data.ts).
 *
 *   CONFIRM_PORTAL_CHECK=yes npx tsx scripts/portal-check-account.ts --create
 *   CONFIRM_PORTAL_CHECK=yes npx tsx scripts/portal-check-account.ts --cleanup
 */
import "dotenv/config";
import { hashSync } from "bcryptjs";
import { Client } from "pg";

const EMAIL = "portal-check@findmaids.test";
const PASSWORD = "Findmaids-Check-12345";
const SLUG = "portal-check";

function guard() {
  if (process.env.CONFIRM_PORTAL_CHECK !== "yes") {
    throw new Error(
      "Set CONFIRM_PORTAL_CHECK=yes to write the throwaway production account.",
    );
  }
}

async function pg() {
  const client = new Client({ connectionString: process.env.DIRECT_URL });
  await client.connect();
  return client;
}

async function removeSupabaseIdentity() {
  const supabaseUrl = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !key) return;
  const list = (await fetch(
    `${supabaseUrl}/auth/v1/admin/users?per_page=100`,
    { headers: { apikey: key, Authorization: `Bearer ${key}` } },
  )
    .then((r) => r.json())
    .catch(() => null)) as { users?: Array<{ id: string; email?: string }> };
  for (const u of list?.users ?? []) {
    if (u.email !== EMAIL) continue;
    await fetch(`${supabaseUrl}/auth/v1/admin/users/${u.id}`, {
      method: "DELETE",
      headers: { apikey: key, Authorization: `Bearer ${key}` },
    }).catch(() => null);
  }
}

async function cleanup() {
  guard();
  const client = await pg();
  await client.query(`DELETE FROM "Agency" WHERE slug = $1`, [SLUG]);
  await client.query(`DELETE FROM "User" WHERE email = $1`, [EMAIL]);
  await client.end();
  await removeSupabaseIdentity();
  console.log(`cleaned up ${EMAIL}`);
}

async function create() {
  guard();
  await cleanup();

  const passwordHash = hashSync(PASSWORD, 12);
  const now = new Date();
  const userId = `check${Date.now()}`;

  const client = await pg();
  await client.query(
    `INSERT INTO "User" (id, email, name, "passwordHash", role, "emailVerified", disabled, "createdAt", "updatedAt")
     VALUES ($1, $2, 'Portal Check', $3, 'AGENCY'::"UserRole", now(), false, now(), now())`,
    [userId, EMAIL, passwordHash],
  );
  await client.query(
    `INSERT INTO "Agency" (id, "ownerId", name, slug, description, address, city, province, phone, email,
       services, "serviceLocations", "nationalitiesServed", languages, status, "verifiedBadge",
       "profileCompleteness", "onboardingStep", "submittedAt", "verifiedAt", "adminNote", "createdAt", "updatedAt")
     VALUES ('check-agency', $1, 'Portal Check Agency', $2, 'Throwaway account for portal health check.',
       '1 Check Road', 'Singapore', 'Central', '+65 6000 0000', $3,
       ARRAY['Full-time'], ARRAY['Central'], ARRAY['Filipino'], ARRAY['English'],
       'APPROVED'::"AgencyStatus", true, 100, 5, now(), now(), 'findmaids:sample-data', now(), now())`,
    [userId, SLUG, EMAIL],
  );
  await client.end();

  console.log(`created ${EMAIL} with password ${PASSWORD}`);
}

const mode = process.argv[2];
if (mode === "--cleanup") cleanup();
else if (mode === "--create") create();
else {
  console.error("usage: npx tsx scripts/portal-check-account.ts --create | --cleanup");
  process.exit(1);
}