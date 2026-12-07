import type { ReactNode } from "react";

/**
 * Maid search pages render inside the shared public SiteShell (same header,
 * tab nav and footer as the landing page and the Maid Agency directory).
 *
 * maids.css is imported directly on /maids/search/page.tsx so that the CSS
 * chunk is only preloaded on pages that actually use the .fm-* styles. The
 * /maids/[id] maid profile page does not use any maids.css classes, so
 * preloading it there would trigger an unused CSS preload warning.
 */
export default function MaidsLayout({ children }: { children: ReactNode }) {
  return children;
}
