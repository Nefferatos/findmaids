"use client";

import { useState } from "react";
import Image from "next/image";
import { Lock } from "lucide-react";
import { maidInitials } from "@/lib/maid-photo";
import { PhotoLockOverlay, useUnlocked } from "@/components/maid-privacy";

/**
 * Maid portrait that never renders a broken image.
 *
 * The profile may point at a photo that has since been removed, so a failed load
 * falls back to the maid's initials (the same placeholder the listing cards use).
 * Client-side only for the `onError` handler.
 */
export function MaidPhoto({
  src,
  name,
  sizes,
  priority = false,
  className = "",
  placeholderClassName = "",
}: {
  src: string | null;
  name: string;
  sizes?: string;
  priority?: boolean;
  className?: string;
  placeholderClassName?: string;
}) {
  const [failed, setFailed] = useState(false);
  const unlocked = useUnlocked();

  if (!src || failed) {
    if (!unlocked) {
      return (
        <span
          className={`${placeholderClassName} relative`}
          aria-hidden="true"
        >
          <span className="text-muted-foreground absolute inset-0 flex flex-col items-center justify-center gap-1">
            <Lock className="size-5" />
            <span className="text-[0.62rem] font-bold">Sign in to view</span>
          </span>
        </span>
      );
    }
    return (
      <span className={placeholderClassName} aria-hidden="true">
        {maidInitials(name)}
      </span>
    );
  }

  return (
    <>
      <Image
        src={src}
        alt={unlocked ? `${name} profile photo` : ""}
        fill
        sizes={sizes ?? "(min-width: 1024px) 320px, 100vw"}
        priority={priority}
        className={className}
        style={unlocked ? undefined : { filter: "blur(14px)" }}
        onError={() => setFailed(true)}
        unoptimized
      />
      {!unlocked && <PhotoLockOverlay />}
    </>
  );
}
