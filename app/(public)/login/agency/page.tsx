import Link from "next/link";
import { Suspense } from "react";
import { LoginForm } from "@/components/forms";
import { Container } from "@/components/site";

export const metadata = {
  title: "Agency login | FindMaids",
  description: "Log in to your FindMaids agency account.",
};

export default function AgencyLoginPage() {
  return (
    <Container className="grid min-h-[65vh] max-w-xl place-items-center py-12">
      <section className="w-full rounded-md border bg-white p-6 sm:p-8">
        <p className="text-primary text-sm font-bold uppercase">For agencies</p>
        <h1 className="font-display mt-2 text-3xl font-bold">Agency login</h1>
        <p className="text-muted-foreground mt-2 mb-6 text-sm">
          Sign in with the email or username and password for your agency
          account. Verify your email before using password login.
        </p>
        <Suspense fallback={<p>Loading sign-in…</p>}>
          <LoginForm accountType="agency" />
        </Suspense>
        <div className="mt-5 flex flex-wrap justify-between gap-4 text-sm">
          <Link className="underline" href="/forgot-password">
            Forgot password?
          </Link>
          <Link className="underline" href="/register/agency">
            Create agency account
          </Link>
        </div>
        <p className="mt-5 border-t pt-4 text-sm">
          Looking for domestic help?{" "}
          <Link className="text-primary font-bold underline" href="/login">
            Employer login
          </Link>
        </p>
      </section>
    </Container>
  );
}
