"use client";

import { SessionProvider as NextAuthSessionProvider } from "next-auth/react";
import type { ReactNode } from "react";

/**
 * Client wrapper that makes `useSession()` (and therefore the maid privacy
 * blur) available to every client component. Server components stay as-is —
 * this only adds a client boundary around the rendered tree.
 */
export function SessionProvider({ children }: { children: ReactNode }) {
  return <NextAuthSessionProvider>{children}</NextAuthSessionProvider>;
}