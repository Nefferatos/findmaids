# FindMaids

FindMaids is a Singapore-focused directory and advertising platform for independent domestic staffing agencies based in Singapore. Agencies can describe overseas service locations, which are displayed on their profiles and can be searched by exact service-location text, and publish a maid roster on their public profile. The app includes public pages, agency onboarding and dashboard, admin moderation and test-only payment flows, reports, and opt-in deterministic AI demo workflows. Automated card-on-file renewal and external AI provider calls are not enabled.

## Requirements

- Node.js 20.19+ (or a supported current LTS); CI and the Cloudflare deploy build use Node 22 (see `.nvmrc`)
- npm
- A Supabase project for Postgres, Storage and Auth
- Docker Desktop only if you choose to run local PostgreSQL instead

> **Why Node.js 20.19+ matters.** Tailwind CSS 4.3 ships `@tailwindcss/node` as CommonJS but depends on the ESM-only `magic-string` 1.x, so the Turbopack loader can only load it through Node's `require(esm)` support (unflagged from Node 20.19 and 22.12). On older Node versions the build fails with `require() of ES Module ... magic-string\dist\index.mjs not supported`. `package.json` pins `@tailwindcss/node`'s `magic-string` back to the dual CJS/ESM `0.30.21` so the build also works on Node < 20.19; drop that override once every environment runs a current LTS.

## Local setup

Run from the `findmaids` directory. For Supabase, copy the project pooler URL into `DATABASE_URL`, direct URL into `DIRECT_URL`, and configure the two Storage buckets and server-only key as described in [docs/SUPABASE_SETUP.md](docs/SUPABASE_SETUP.md):

```powershell
Copy-Item .env.example .env
# Set the Supabase and strong auth secrets in .env.
npm install
npx prisma migrate deploy
npm run seed
npm run dev
```

Open <http://localhost:3000>. `/api/health` reports database and AI-provider status. The default AI provider is `mock` and makes no external AI calls. Run checks with:

```powershell
npm run lint
npm test
npx tsc --noEmit
npm run build
npm run test:e2e
```

The `.env.example` defaults to `PAYMENT_PROVIDER=mock`, uses provisional SGD amounts, and keeps manual bank transfer disabled. No real payment provider is approved or configured for the Singapore site. Do not collect real payments until a suitable provider, legal/tax wording, and reconciliation process have been reviewed. Read [docs/PAYMENTS.md](docs/PAYMENTS.md) for payment setup and safeguards.

The Playwright enquiry test requires an approved agency row and `E2E_AGENCY_SLUG` set to its slug. The account lifecycle test uses the database and requires migrations.

## Configuration

`.env` and secret-bearing env files are git-ignored; `.env.example` contains placeholders only. Set matching strong random values for `AUTH_SECRET` and `NEXTAUTH_SECRET`. Google sign-in is hosted by Supabase: enable Authentication > Providers > Google there, allow `<site>/api/auth/supabase/callback` as a redirect URL, and set `NEXT_PUBLIC_GOOGLE_AUTH_ENABLED=true` at build time (see `docs/SUPABASE_SETUP.md`). Resend delivery requires `RESEND_API_KEY` and a verified `EMAIL_FROM`; without a key, emails are logged to the server console for development only. Optional Cloudflare Turnstile requires both `NEXT_PUBLIC_TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY`.

Payment configuration uses `PAYMENT_PROVIDER=mock` for non-production tests and `PAYMENT_WEBHOOK_SECRET`; the PayMongo adapter is not available for the Singapore business configuration. Configure `CRON_SECRET` for the subscription lifecycle job and `DATA_REQUEST_EMAIL` for privacy request notifications. Supabase Postgres uses `DATABASE_URL` (pooled URL for runtime) and `DIRECT_URL` (direct connection for Prisma migrations). Supabase Storage uses `SUPABASE_URL`, server-only `SUPABASE_SERVICE_ROLE_KEY`, and public/private buckets named by `SUPABASE_MEDIA_BUCKET` and `SUPABASE_PRIVATE_BUCKET`. Create the media bucket as public and the private bucket as private; private objects are served only through authenticated app routes. Storage requires Supabase configuration in development and production.

The consent, Terms, Privacy, and Cookie copy is draft text and requires review by qualified Singapore counsel/privacy professionals before launch. Enquiry details are sent only to the selected agency and the employer confirmation goes to the submitting email. Agency listings and reviews do not constitute a guarantee or endorsement. Review retention and cross-border data handling with qualified advisers.

Gold and Platinum plan amounts are provisional SGD test values (999/9,990 and 1,999/19,990); Basic Free is SGD 0. They are not approved launch prices. Upgrades use remaining-period proration; downgrades apply at renewal. Real payment collection is not enabled. The employer assistant and agency draft helpers are disabled by default, make no external AI calls in mock mode, and are managed via Admin > Settings > `featureFlags`.

## Deployment

Production runs on Cloudflare Workers through OpenNext (`wrangler.jsonc`, `.open-next/worker.js`).
Pushes to `main` run `.github/workflows/deploy.yml`. The workflow needs these **repository secrets**
(Settings → Secrets and variables → Actions):

| Secret                                                                                                                                   | Used for                                                                                                         |
| ---------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `CLOUDFLARE_API_TOKEN`                                                                                                                   | `wrangler deploy` (Workers Scripts: Edit + Account: Read)                                                        |
| `CLOUDFLARE_ACCOUNT_ID`                                                                                                                  | Target account                                                                                                   |
| `DATABASE_URL`, `DIRECT_URL`                                                                                                             | Optional; apply Prisma migrations before deploying (the Worker itself connects through the `HYPERDRIVE` binding) |
| `AUTH_SECRET`, `NEXTAUTH_SECRET`, `TOTP_ENCRYPTION_KEY`, `CRON_SECRET`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_ANON_KEY` | Build-time env; runtime values are also stored with `wrangler secret put`                                        |

Without `CLOUDFLARE_API_TOKEN` the deploy step stops in `wrangler`'s `requireAuth` (wrangler only
prints the path of its own log). The workflow now tails that log and prints the bundle sizes as
annotations on failure, so a missing token is visible instead of a silent failure.

Manual deploy from a machine with a wrangler login (`wrangler login`), on Node 22 (`.nvmrc`):

```bash
npm run deploy:cf
```

`npm run deploy:cf` builds with OpenNext, prunes build-only packages from the bundle, and deploys the
Worker. `OPEN_NEXT_DEPLOY=true` skips wrangler's OpenNext delegation (there is no incremental cache to
populate).

## Project structure

- `app/(public)`: employer-facing pages
- `app/(agency)`: onboarding, billing and role-protected dashboard
- `app/(admin)`: role-protected moderation, billing, reporting, and operations
- `app/api`: authentication, onboarding, payment, webhook, dashboard, enquiry, review and health endpoints
- `components`: shared responsive UI and forms
- `lib/ai`: provider contracts, guardrails, logging, feature flags, prompts, grounded demo tools
- `lib/directory.ts` and `lib/ranking.ts`: directory filters and recommendation ranking
- `prisma`: PostgreSQL/pgvector schema, migrations, and development seed
- `content/guides`: MDX articles
- `docs/PAYMENTS.md`: provider and lifecycle setup
- `docs/SUPABASE_SETUP.md`: Supabase Postgres, Storage and Auth (sign-up/sign-in) setup
- `docs/ADMIN_ACCOUNT_SETUP.md`: creating and bootstrapping an ADMIN account in Supabase
- `tests`: Vitest unit tests; `e2e`: Playwright browser smoke tests

`KnowledgeDocument.embedding` uses PostgreSQL `vector(1536)`. After schema changes, run `npx prisma generate` and create/apply a migration.
