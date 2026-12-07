"use client";

import Link from "next/link";
import { Lock } from "lucide-react";
import type { ReactNode } from "react";
import { useUnlocked } from "@/components/maid-privacy";

/**
 * Blurs a block of maid details for anonymous visitors and overlays a
 * "Sign in to view" prompt. Mirrors the name/photo blur in maid-privacy.tsx:
 * the values remain in the markup but are unreadable and non-interactive until
 * Auth.js confirms a signed-in session.
 */
export function MaidInfoGate({ children }: { children: ReactNode }) {
  const unlocked = useUnlocked();

  if (unlocked) return <>{children}</>;

  return (
    <div className="relative">
      <div
        aria-hidden="true"
        style={{ filter: "blur(6px)", userSelect: "none", pointerEvents: "none" }}
      >
        {children}
      </div>
      <div className="absolute inset-0 z-10 flex items-center justify-center p-6">
        <Link
          href="/login"
          className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-[var(--border)] bg-white px-4 text-sm font-bold shadow-md hover:bg-[var(--muted)]"
        >
          <Lock aria-hidden="true" className="size-4" />
          Sign in to view full details
        </Link>
      </div>
    </div>
  );
}