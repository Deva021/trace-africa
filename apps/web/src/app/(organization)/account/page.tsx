import type { Metadata } from "next";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { FormAlert } from "@/features/auth/components/auth-field";
import { SignOutButton } from "@/features/auth/components/sign-out-button";
import { requireUser } from "@/features/auth/server/session";
import { RoleBadge, VerificationStatusBadge } from "@/features/organizations/components/badges";
import { listMyOrganizations } from "@/features/organizations/server/memberships";

export const metadata: Metadata = { title: "Your account" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function AccountPage({ searchParams }: { searchParams: SearchParams }) {
  const user = await requireUser("/account");
  const params = await searchParams;
  const { organizations, failed } = await listMyOrganizations();

  return (
    <div className="mx-auto max-w-5xl space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-3xl font-bold tracking-tight text-[#102325]">Your account</h1>
          <p className="mt-1 break-all text-sm text-[#4a5d5e]">
            Signed in as <strong>{user.email ?? "unknown email"}</strong>
          </p>
        </div>
        <SignOutButton />
      </div>

      {params.signOutError ? (
        <FormAlert tone="error">We could not sign you out. Check your connection and try again.</FormAlert>
      ) : null}

      <section className="rounded-xl border border-[#dce4e0] bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-[#102325]">Your organizations</h2>
          {organizations.length > 0 ? (
            <Link href="/onboarding" className={buttonVariants({ variant: "outline", size: "sm" })}>
              Create organization
            </Link>
          ) : null}
        </div>
        {failed ? (
          <div className="mt-4">
            <FormAlert tone="error">Your organizations could not be loaded. Refresh the page to try again.</FormAlert>
          </div>
        ) : organizations.length === 0 ? (
          <div className="mt-4 space-y-4">
            <p className="text-sm text-[#4a5d5e]">
              You are not a member of any organization yet. Create one to become its Owner, or ask an Owner to send you
              an invitation link for this email address.
            </p>
            <Link href="/onboarding" className={buttonVariants()}>
              Create your organization
            </Link>
          </div>
        ) : (
          <ul className="mt-4 divide-y divide-[#eef2ef]">
            {organizations.map((organization) => (
              <li key={organization.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <Link
                  href={`/org/${organization.id}`}
                  className="min-w-0 break-words font-medium text-[#102325] underline-offset-2 hover:text-[#0d6e52] hover:underline"
                >
                  {organization.name}
                </Link>
                <span className="flex flex-wrap gap-2">
                  <RoleBadge role={organization.role} />
                  <VerificationStatusBadge status={organization.verificationStatus} />
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
