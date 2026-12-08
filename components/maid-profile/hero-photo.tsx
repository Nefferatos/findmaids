"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Lock } from "lucide-react";
import { maidInitials } from "@/lib/maid-photo";

/**
 * Hero portrait. For anonymous visitors the clear photo is never rendered —
 * the server passes `src=null` and this shows a locked placeholder instead, so
 * the image URL does not reach logged-out page data (server-side gating, not
 * CSS).
 */
export function HeroPhoto({
  src,
  name,
  authenticated,
}: {
  src: string | null;
  name: string;
  authenticated: boolean;
}) {
  const [failed, setFailed] = useState(false);
  const path = usePathname() ?? "/maids";

  if (!authenticated || !src || failed) {
    return (
      <div className="bg-muted relative flex aspect-[240/410] w-full flex-col items-center justify-center gap-3 overflow-hidden rounded-xl border p-5 text-center">
        {authenticated ? (
          <span
            aria-hidden="true"
            className="text-primary font-display grid size-full place-items-center text-4xl font-bold"
          >
            {maidInitials(name)}
          </span>
        ) : (
          <>
            <Lock aria-hidden="true" className="size-6 text-muted-foreground" />
            <p className="text-sm font-semibold">Log in to see clear photos</p>
            <div className="flex flex-wrap justify-center gap-2">
              <Link
                href={`/login?callbackUrl=${encodeURIComponent(path)}`}
                className="bg-primary inline-flex min-h-10 items-center rounded-md px-4 text-sm font-bold text-white"
              >
                Log in
              </Link>
              <Link
                href="/register"
                className="inline-flex min-h-10 items-center rounded-md border border-[var(--border)] bg-white px-4 text-sm font-bold"
              >
                Register
              </Link>
            </div>
          </>
        )}
      </div>
    );
  }

  return (
    <div className="bg-muted relative aspect-[240/410] w-full overflow-hidden rounded-xl border">
      <Image
        src={src}
        alt={`${name} profile photo`}
        fill
        sizes="(min-width: 1024px) 240px, (min-width: 768px) 30vw, 100vw"
        priority
        className="object-cover object-top"
        unoptimized
        onError={() => setFailed(true)}
      />
    </div>
  );
}
