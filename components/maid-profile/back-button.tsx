"use client";

import { ArrowLeft } from "lucide-react";
import { useRouter } from "next/navigation";

/** Goes back in history; falls back to the maid list. */
export function BackButton() {
  const router = useRouter();
  return (
    <button
      type="button"
      onClick={() => {
        if (window.history.length > 1) router.back();
        else router.push("/maids");
      }}
      className="text-primary inline-flex items-center gap-1 text-sm font-bold hover:underline"
    >
      <ArrowLeft aria-hidden="true" className="size-4" />
      Back to search results
    </button>
  );
}