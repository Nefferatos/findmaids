"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRouter } from "next/navigation";

const googleEnabled = process.env.NEXT_PUBLIC_GOOGLE_AUTH_ENABLED === "true";
const facebookEnabled =
  process.env.NEXT_PUBLIC_FACEBOOK_AUTH_ENABLED === "true";

/**
 * Inline sign-in prompt shown only to anonymous visitors. Google/Facebook are
 * brokered by Supabase and return the visitor to this same page via `?next=`.
 */
export function SignInCard({ name }: { name: string }) {
  const path = usePathname() ?? "";
  const router = useRouter();
  const callback = encodeURIComponent(path);
  const [email, setEmail] = useState("");

  const providerClass =
    "flex min-h-11 w-full items-center justify-center gap-2 rounded-md border border-[var(--border)] bg-white px-4 text-sm font-semibold hover:bg-[var(--muted)]";

  return (
    <section id="signin" className="rounded-2xl border border-[var(--border)] bg-white p-5">
      <h2 className="font-display text-xl font-bold">
        Please sign in to see {name}&apos;s full bio-data
      </h2>
      <p className="text-muted-foreground mt-1 text-sm">
        Sign in to see her date of birth, place of birth, height &amp; weight,
        full introduction and download her bio-data.
      </p>

      <form
        className="mt-4 space-y-2"
        onSubmit={(event) => {
          event.preventDefault();
          router.push(`/login?callbackUrl=${callback}`);
        }}
      >
        <label className="block text-sm font-semibold">
          Email
          <input
            className="mt-1 block min-h-11 w-full rounded-md border bg-white px-3 py-2 text-base"
            name="email"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            autoComplete="email"
          />
        </label>
        <button
          type="submit"
          className="bg-primary min-h-11 w-full rounded-md px-4 font-bold text-white"
        >
          Continue
        </button>
      </form>

      <div className="text-muted-foreground my-3 flex items-center gap-3 text-xs">
        <span className="h-px flex-1 bg-[var(--border)]" />
        OR
        <span className="h-px flex-1 bg-[var(--border)]" />
      </div>

      <div className="space-y-2">
        {googleEnabled && (
          <a href={`/api/auth/supabase/google?next=${callback}`} className={providerClass}>
            Continue with Google
          </a>
        )}
        {facebookEnabled && (
          <a
            href={`/api/auth/supabase/facebook?next=${callback}`}
            className={providerClass}
          >
            Continue with Facebook
          </a>
        )}
        {!googleEnabled && !facebookEnabled && (
          <Link href={`/login?callbackUrl=${callback}`} className={providerClass}>
            Continue with email
          </Link>
        )}
      </div>
    </section>
  );
}