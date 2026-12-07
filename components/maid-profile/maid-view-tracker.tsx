"use client";

import { useEffect } from "react";

/** Increments a maid's public view count (only with analytics consent). */
export function MaidViewTracker({ maidId }: { maidId: string }) {
  useEffect(() => {
    if (localStorage.getItem("findmaids-cookie-consent") !== "analytics-v1")
      return;
    void fetch(`/api/maids/${maidId}/view`, { method: "POST", keepalive: true });
  }, [maidId]);
  return null;
}