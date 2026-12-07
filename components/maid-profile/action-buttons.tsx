"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarClock, Download, Heart, MessageSquare } from "lucide-react";

const heartClass = "text-muted-foreground hover:text-red-600 transition-colors";
const heartPinnedClass = "text-red-600";

/** Persistent shortlist heart. Anonymous visitors are sent to log in. */
export function ShortlistHeart({
  maidId,
  authenticated,
  className = "",
}: {
  maidId: string;
  authenticated: boolean;
  className?: string;
}) {
  const path = usePathname() ?? "";
  const [active, setActive] = useState(false);

  useEffect(() => {
    if (!authenticated) return;
    void fetch(`/api/shortlist?maidId=${encodeURIComponent(maidId)}`)
      .then((response) => response.json())
      .then((data: { shortlisted?: boolean }) =>
        setActive(Boolean(data?.shortlisted)),
      )
      .catch(() => {});
  }, [authenticated, maidId]);

  if (!authenticated) {
    return (
      <Link
        href={`/login?callbackUrl=${encodeURIComponent(path)}`}
        aria-label="Shortlist this maid"
        title="Shortlist"
        className={`inline-flex items-center justify-center ${className}`}
      >
        <Heart className={`size-5 ${heartClass}`} />
      </Link>
    );
  }

  async function toggle() {
    const next = !active;
    setActive(next);
    await fetch("/api/shortlist", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ maidId }),
    })
      .then((response) => response.json())
      .then((data: { shortlisted?: boolean }) =>
        setActive(Boolean(data?.shortlisted)),
      )
      .catch(() => setActive(!next));
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={active}
      aria-label={active ? "Remove from shortlist" : "Shortlist this maid"}
      title="Shortlist"
      className={`inline-flex items-center justify-center ${className}`}
    >
      <Heart
        className={`size-5 ${active ? heartPinnedClass : heartClass}`}
        fill={active ? "currentColor" : "none"}
      />
    </button>
  );
}

/** Action buttons shown under the hero portrait. */
export function ActionButtons({
  maidId,
  authenticated,
  biodataHref,
}: {
  maidId: string;
  authenticated: boolean;
  biodataHref: string;
}) {
  const path = usePathname() ?? "";
  const outline =
    "flex min-h-11 w-full items-center justify-center gap-2 rounded-md border border-[var(--border)] bg-white px-3 text-sm font-semibold hover:bg-[var(--muted)]";

  return (
    <div className="space-y-2">
      {authenticated ? (
        <a href={biodataHref} className={outline}>
          <Download aria-hidden="true" className="size-4" />
          Download bio-data (PDF)
        </a>
      ) : (
        <Link
          href={`/login?callbackUrl=${encodeURIComponent(path)}`}
          className={outline}
        >
          <Download aria-hidden="true" className="size-4" />
          Download bio-data (PDF)
        </Link>
      )}
      <a href="#enquire" className={outline}>
        <MessageSquare aria-hidden="true" className="size-4" />
        Contact agency
      </a>
      <a href="#enquire" className={outline}>
        <CalendarClock aria-hidden="true" className="size-4" />
        Request interview
      </a>
      <span
        className={`${outline} cursor-default justify-between`}
        aria-label="Shortlist"
      >
        Shortlist
        <ShortlistHeart maidId={maidId} authenticated={authenticated} />
      </span>
    </div>
  );
}