import { Suspense } from "react";
import { Container } from "@/components/site";
import { SupabaseOAuthComplete } from "@/components/supabase-oauth-complete";

export const metadata = {
  title: "Signing in | FindMaids",
  description: "Completing your Google sign-in.",
  robots: { index: false, follow: false },
};

/**
 * Landing page for the Supabase Google flow. It carries no user data of its
 * own; the session comes from the `/api/auth/*` provider call the client makes.
 */
export default function SupabaseOAuthCompletePage() {
  return (
    <Container className="grid min-h-[65vh] max-w-xl place-items-center py-12">
      <section className="w-full rounded-md border bg-white p-6 text-center sm:p-8">
        <p className="text-primary text-sm font-bold uppercase">One moment</p>
        <h1 className="font-display mt-2 mb-4 text-2xl font-bold">
          Signing you in
        </h1>
        <Suspense fallback={<p className="text-sm">Completing sign-in…</p>}>
          <SupabaseOAuthComplete />
        </Suspense>
      </section>
    </Container>
  );
}
