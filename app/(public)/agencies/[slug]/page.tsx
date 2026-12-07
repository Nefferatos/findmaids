import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import nextDynamic from "next/dynamic";
import { auth } from "@/auth";
import { Phone } from "lucide-react";
import { Container } from "@/components/site";
import { DataUnavailable } from "@/components/data-unavailable";
import { AvailableMaids } from "@/components/agency-profile/available-maids";
import { OpenRequirementsButton } from "@/components/agency-profile/open-requirements";
import { AgencyEnquiryWidget } from "@/components/agency-enquiry-widget";
import {
  agencyDescriptionHtml,
  getAgencyDetail,
  type AgencyDetail,
} from "@/lib/agency-detail";
import { logger } from "@/lib/logger";

const AgencyMap = nextDynamic(
  () => import("@/components/agency-profile/agency-map").then((m) => m.AgencyMap),
  { ssr: false },
);

export const dynamic = "force-dynamic";

const loadAgency = cache((slug: string, authenticated: boolean) =>
  getAgencyDetail(slug, { authenticated }),
);

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  let agency: Awaited<ReturnType<typeof loadAgency>> = null;
  try {
    agency = await loadAgency(slug, false);
  } catch {
    return { title: "Maid Agency in Singapore | FindMaids" };
  }
  if (!agency) notFound();
  const serving = [agency.address, agency.city, agency.province, "Singapore"]
    .filter(Boolean)
    .join(", ");
  return {
    title: `${agency.name} | Maid Agency in Singapore`,
    description: `Licensed maid agency ${agency.name} at ${serving}. ${agency.maidCount} maids available across ${agency.nationalitiesCount} nationalities.`,
  };
}

function AgencyHero({ agency }: { agency: AgencyDetail }) {
  const handled = agency.nationalitiesServed.join(", ");
  return (
    <section className="rounded-2xl border border-[var(--border)] bg-white p-4 sm:p-6">
      <div className="flex flex-col gap-5 md:flex-row md:items-start">
        <span className="bg-muted grid size-24 shrink-0 place-items-center overflow-hidden rounded-md border">
          {agency.logoUrl ? (
            <Image
              src={agency.logoUrl}
              alt={`${agency.name} logo`}
              width={96}
              height={96}
              className="h-full w-full object-contain"
              unoptimized
            />
          ) : (
            <span className="text-muted-foreground text-xs font-bold">No logo</span>
          )}
        </span>

        <div className="min-w-0 flex-1">
          {agency.licenseNumber && (
            <span className="inline-flex items-center rounded-md bg-green-100 px-2.5 py-1 text-xs font-bold text-green-700">
              MOM Licence No: {agency.licenseNumber}
            </span>
          )}
          <h1 className="font-display mt-2 text-3xl font-bold tracking-tight sm:text-4xl">
            {agency.name}
          </h1>
          <p className="text-muted-foreground mt-1 text-sm">
            Maid agency in Singapore
            {handled ? ` · ${handled}` : ""} ·{" "}
            <a href="#agency-map" className="text-primary hover:underline">
              View on map
            </a>
          </p>

          <div className="mt-4 flex gap-6">
            <div>
              <p className="font-display text-2xl font-bold">{agency.maidCount}</p>
              <p className="text-muted-foreground text-xs">maids available</p>
            </div>
            <div>
              <p className="font-display text-2xl font-bold">{agency.nationalitiesCount}</p>
              <p className="text-muted-foreground text-xs">nationalities</p>
            </div>
          </div>

          {agency.chips.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-2">
              {agency.chips.map((chip) => (
                <Link
                  key={chip.nationality}
                  href={chip.href}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] px-3 py-1 text-sm font-semibold hover:bg-[var(--muted)]"
                >
                  {chip.flag && <span aria-hidden="true">{chip.flag}</span>}
                  {chip.nationality} maid
                  <span className="text-muted-foreground">{chip.count}</span>
                </Link>
              ))}
            </div>
          )}
        </div>

        <div className="flex shrink-0 flex-col gap-2">
          {agency.phone && (
            <a
              href={`tel:${agency.phone}`}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-md bg-orange-500 px-4 text-sm font-bold text-white hover:brightness-95"
            >
              <Phone aria-hidden="true" className="size-4" />
              Call {agency.phone}
            </a>
          )}
          {agency.website && (
            <a
              href={agency.website}
              target="_blank"
              rel="noopener nofollow"
              className="inline-flex min-h-11 items-center justify-center rounded-md border border-[var(--border)] px-4 text-sm font-bold hover:bg-[var(--muted)]"
            >
              Visit website
            </a>
          )}
        </div>
      </div>
    </section>
  );
}

function ContactCard({ agency }: { agency: AgencyDetail }) {
  const rows: { label: string; value: React.ReactNode }[] = [];
  if (agency.phone)
    rows.push({ label: "Office phone", value: <a className="text-primary hover:underline" href={`tel:${agency.phone}`}>{agency.phone}</a> });
  if (agency.whatsapp)
    rows.push({ label: "Mobile", value: <a className="text-primary hover:underline" href={`tel:${agency.whatsapp}`}>{agency.whatsapp}</a> });
  if (agency.email)
    rows.push({ label: "Email", value: <a className="text-primary hover:underline" href={`mailto:${agency.email}`}>{agency.email}</a> });
  if (agency.website)
    rows.push({ label: "Website", value: <a className="text-primary hover:underline" href={agency.website} target="_blank" rel="noopener nofollow">{agency.website.replace(/^https?:\/\//, "")}</a> });
  if (agency.contactPerson)
    rows.push({ label: "Contact person", value: agency.contactPerson });
  if (agency.address)
    rows.push({
      label: "Address",
      value: (
        <span>{agency.address} <a href="#agency-map" className="text-primary hover:underline">View on map</a></span>
      ),
    });

  return (
    <section className="rounded-2xl border border-[var(--border)] bg-white p-5">
      <h2 className="font-display text-xl font-bold">Contact details</h2>
      <p className="text-muted-foreground mt-1 text-sm">
        {agency.name}
        {agency.licenseNumber ? ` · Licence ${agency.licenseNumber}` : ""}
      </p>
      <dl className="mt-3 space-y-2 text-sm">
        {rows.map((row) => (
          <div key={row.label}>
            <dt className="text-muted-foreground text-xs font-bold uppercase">{row.label}</dt>
            <dd>{row.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function directionsHref(office: { latitude: number | null; longitude: number | null; address: string }) {
  if (office.latitude !== null && office.longitude !== null)
    return `https://www.google.com/maps/dir/?api=1&destination=${office.latitude},${office.longitude}`;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(office.address)}`;
}

function OfficeHoursCard({ agency }: { agency: AgencyDetail }) {
  const hasMap = agency.branches.some((b) => b.latitude !== null && b.longitude !== null);
  return (
    <section className="rounded-2xl border border-[var(--border)] bg-white p-5">
      <h2 className="font-display text-xl font-bold">Address &amp; office hours</h2>
      <div className="mt-4 space-y-4">
        {agency.branches.map((office) => (
          <div key={`${office.name}-${office.address}`} className="rounded-xl border border-[var(--border)] p-4">
            <h3 className="font-bold">{office.name}</h3>
            {office.address && <p className="text-muted-foreground mt-1 text-sm">{office.address}</p>}
            {office.openingHours && <p className="mt-1 text-sm">{office.openingHours}</p>}
            <a
              href={directionsHref(office)}
              target="_blank"
              rel="noopener nofollow"
              className="mt-3 inline-flex min-h-10 items-center justify-center rounded-md border border-[var(--border)] px-3 text-sm font-bold hover:bg-[var(--muted)]"
            >
              Directions
            </a>
          </div>
        ))}
      </div>
      {hasMap && (
        <div className="mt-4">
          <AgencyMap branches={agency.branches} />
        </div>
      )}
    </section>
  );
}

function MainColumn({
  agency,
  visibleMaids,
  authenticated,
}: {
  agency: AgencyDetail;
  visibleMaids: AgencyDetail["maids"];
  authenticated: boolean;
}) {
  return (
    <div className="min-w-0 space-y-6">
      <section className="rounded-2xl border border-[var(--border)] bg-white p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-xl font-bold">
            Available maids{" "}
            <span className="font-normal text-muted-foreground">
              ({agency.maidCount})
            </span>
          </h2>
          <Link href={`/agency/${agency.slug}/maids`} className="text-primary text-sm font-bold hover:underline">
            Show all {agency.maidCount} maids available from {agency.name} →
          </Link>
        </div>
        <div className="mt-3">
          <AvailableMaids maids={visibleMaids} authenticated={authenticated} />
        </div>
        {agency.maidCount > 0 && (
          <div className="mt-4 text-center">
            <Link href={`/agency/${agency.slug}/maids`} className="inline-flex min-h-11 items-center justify-center rounded-md border border-[var(--border)] px-4 text-sm font-bold hover:bg-[var(--muted)]">
              View all {agency.maidCount} maids from {agency.name} →
            </Link>
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-[var(--border)] bg-white p-5">
        <h2 className="font-display text-xl font-bold">Maid Agency Introduction</h2>
        {agency.description ? (
          <div
            className="text-muted-foreground mt-2 text-sm leading-6"
            dangerouslySetInnerHTML={{ __html: agencyDescriptionHtml(agency.description) }}
          />
        ) : (
          <p className="text-muted-foreground mt-2 text-sm">No introduction provided.</p>
        )}
      </section>

      <OfficeHoursCard agency={agency} />
    </div>
  );
}

function SidebarColumn({ agency }: { agency: AgencyDetail }) {
  return (
    <aside className="space-y-6 lg:sticky lg:top-6 lg:self-start">
      <ContactCard agency={agency} />
      <section className="rounded-2xl border border-[var(--border)] bg-white p-5">
        <h2 className="font-display text-xl font-bold">Can&apos;t find the right maid?</h2>
        <p className="text-muted-foreground mt-1 text-sm">
          Send your requirements to licensed maid agencies, and agencies with a
          suitable maid will contact you.
        </p>
        <OpenRequirementsButton className="mt-4 inline-flex min-h-11 w-full items-center justify-center rounded-md bg-orange-500 px-4 text-sm font-bold text-white hover:brightness-95" />
        <Link href="/maid-agency" className="mt-2 inline-flex min-h-11 w-full items-center justify-center rounded-md border border-[var(--border)] px-4 text-sm font-bold hover:bg-[var(--muted)]">
          All maid agencies
        </Link>
      </section>
    </aside>
  );
}

export default async function AgencyProfilePage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ nationality?: string | string[] }>;
}) {
  const { slug } = await params;
  const query = await searchParams;
  const nationalityFilter = Array.isArray(query.nationality)
    ? query.nationality[0]
    : query.nationality;

  const session = await auth();
  const authenticated = Boolean(session?.user?.id);

  let agency: Awaited<ReturnType<typeof loadAgency>> = null;
  let loadFailed = false;
  try {
    agency = await loadAgency(slug, authenticated);
  } catch (error) {
    loadFailed = true;
    logger.error(
      {
        errorType: error instanceof Error ? error.name : "unknown",
        reason: error instanceof Error ? error.message : "unknown",
        agencySlug: slug,
      },
      "Unable to load agency profile",
    );
  }

  if (loadFailed)
    return (
      <DataUnavailable
        title="This agency profile could not be loaded"
        detail="The database did not answer in time, so the profile is not shown. The agency has not been removed - please reload in a moment."
        backHref="/maid-agency"
        backLabel="Back to the agency directory"
      />
    );
  if (!agency) notFound();

  const visibleMaids = nationalityFilter
    ? agency.maids.filter(
        (maid) =>
          maid.nationalityLabel.toLowerCase() ===
          nationalityFilter.toLowerCase(),
      )
    : agency.maids;

  const baseUrl = (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/$/, "");
  const pageUrl = baseUrl ? `${baseUrl}/agencies/${agency.slug}` : undefined;
  const employmentAgency = {
    "@context": "https://schema.org",
    "@type": "EmploymentAgency",
    name: agency.name,
    url: pageUrl,
    image: agency.logoUrl ?? undefined,
    telephone: agency.phone || undefined,
    address: {
      "@type": "PostalAddress",
      streetAddress: agency.address,
      addressLocality: agency.city,
      addressRegion: agency.province,
      postalCode: agency.postalCode ?? undefined,
      addressCountry: "SG",
    },
  };
  const breadcrumb = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: `${baseUrl}/` },
      { "@type": "ListItem", position: 2, name: "Maid agencies", item: `${baseUrl}/maid-agency` },
      { "@type": "ListItem", position: 3, name: agency.name },
    ],
  };

  return (
    <>
      <Container className="py-6 sm:py-10">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(employmentAgency).replace(/</g, "\\u003c"),
          }}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(breadcrumb).replace(/</g, "\\u003c"),
          }}
        />

        <nav aria-label="Breadcrumb" className="text-muted-foreground text-sm">
          <ol className="flex flex-wrap items-center gap-x-1.5">
            <li><Link href="/" className="hover:underline">Home</Link></li>
            <li aria-hidden="true">/</li>
            <li><Link href="/maid-agency" className="hover:underline">Maid agencies</Link></li>
            <li aria-hidden="true">/</li>
            <li className="font-semibold text-black">{agency.name}</li>
          </ol>
        </nav>

        <div className="mt-4">
          <AgencyHero agency={agency} />
        </div>

        <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <MainColumn agency={agency} visibleMaids={visibleMaids} authenticated={authenticated} />
          <SidebarColumn agency={agency} />
        </div>
      </Container>
      <AgencyEnquiryWidget />
    </>
  );
}