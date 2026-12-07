"use client";

import { useState } from "react";
import { Link2 } from "lucide-react";

const enc = encodeURIComponent;

/**
 * "Share this maid" row. Share URLs are opened on demand from the live
 * location, so nothing depends on `window` during render/SSR.
 */
export function ShareRow({ title }: { title: string }) {
  const [copied, setCopied] = useState(false);

  function open(url: string) {
    window.open(url, "_blank", "noopener,noreferrer");
  }

  function email() {
    window.location.href = `mailto:?subject=${enc(title)}&body=${enc(window.location.href)}`;
  }

  function copyLink() {
    void navigator.clipboard?.writeText(window.location.href);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  const cls =
    "text-muted-foreground hover:text-primary text-xs font-semibold hover:underline";

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs font-semibold">
      <span className="text-muted-foreground">Share this maid</span>
      <button
        type="button"
        className={cls}
        onClick={() =>
          open(`https://wa.me/?text=${enc(`${title} ${window.location.href}`)}`)
        }
      >
        WhatsApp
      </button>
      <button
        type="button"
        className={cls}
        onClick={() =>
          open(
            `https://t.me/share/url?url=${enc(window.location.href)}&text=${enc(title)}`,
          )
        }
      >
        Telegram
      </button>
      <button
        type="button"
        className={cls}
        onClick={() =>
          open(
            `https://www.facebook.com/sharer/sharer.php?u=${enc(window.location.href)}`,
          )
        }
      >
        Facebook
      </button>
      <button type="button" className={cls} onClick={email}>
        Email
      </button>
      <button
        type="button"
        className={cls}
        onClick={copyLink}
        aria-live="polite"
      >
        <Link2 aria-hidden="true" className="mr-1 inline size-3.5 align-[-1px]" />
        {copied ? "Link copied" : "Copy link"}
      </button>
    </div>
  );
}