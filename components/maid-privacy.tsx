"use client";

import { Lock } from "lucide-react";
import { useSession } from "next-auth/react";

/**
 * True only once Auth.js confirms a signed-in session (any role). Until the
 * session resolves the visitor is treated as anonymous, so maid names and
 * photos stay blurred rather than flashing into view.
 */
export function useUnlocked(): boolean {
  const { status } = useSession();
  return status === "authenticated";
}

/**
 * Small lock overlay rendered over a blurred maid photo. The parent media
 * container must be `relative` for the overlay to fill it.
 */
export function PhotoLockOverlay() {
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-1 bg-black/25 text-center text-white"
    >
      <Lock className="size-4" />
      <span className="text-[0.62rem] font-bold drop-shadow">
        Sign in to view
      </span>
    </span>
  );
}

/**
 * A maid's name, blurred for anonymous visitors. The real value is still in the
 * DOM only in the sense that the component received it as a prop; visually it is
 * unreadable and non-selectable until the visitor signs in.
 */
export function MaidName({ name }: { name: string }) {
  const unlocked = useUnlocked();
  return (
    <span className="inline-flex max-w-full items-center gap-1.5">
      {!unlocked && (
        <Lock
          aria-hidden="true"
          className="size-3.5 shrink-0 text-muted-foreground"
        />
      )}
      <span
        aria-hidden={unlocked ? undefined : true}
        className="min-w-0 truncate"
        style={unlocked ? undefined : { filter: "blur(6px)", userSelect: "none" }}
      >
        {name}
      </span>
    </span>
  );
}