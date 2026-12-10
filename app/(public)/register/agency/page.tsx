import Link from "next/link";
import { RegisterForm } from "@/components/forms";
import { Container } from "@/components/site";

export const metadata = {
  title: "Create agency account | FindMaids",
  description: "Register your maid agency on FindMaids.",
};

export default function AgencyRegisterPage() {
  return (
    <Container className="grid min-h-[65vh] max-w-xl place-items-center py-12">
      <section className="w-full rounded-md border bg-white p-6 sm:p-8">
        <p className="text-primary text-sm font-bold uppercase">For agencies</p>
        <h1 className="font-display mt-2 mb-2 text-3xl font-bold">
          Create an agency account
        </h1>
        <p className="text-muted-foreground mb-6 text-sm">
          Register your agency to start setting up its profile and maid
          listings.
        </p>
        <RegisterForm
          initialAccountType="agency"
          fixedAccountType
          showGoogleSignup={false}
        />
        <p className="mt-5 text-sm">
          Already registered?{" "}
          <Link
            className="text-primary font-bold underline"
            href="/login/agency"
          >
            Agency login
          </Link>
        </p>
        <p className="mt-3 text-sm">
          Looking for domestic help?{" "}
          <Link
            className="text-primary font-bold underline"
            href="/register/employer"
          >
            Create an employer account
          </Link>
        </p>
      </section>
    </Container>
  );
}
