import type { Metadata } from "next";
import Link from "next/link";
import { PageContainer } from "@/components/layouts/page-container";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Eyebrow } from "@/components/ui/eyebrow";
import { EmptyState } from "@/components/ui/states";
import { FormAlert } from "@/features/auth/components/auth-field";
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
    <PageContainer width="wide">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[#DDD5C3] pb-6">
        <div className="min-w-0 space-y-2">
          <Eyebrow tone="copper">Account &amp; Workspaces</Eyebrow>
          <h1 className="text-3xl font-medium tracking-[-0.03em] text-[#202725]">Your account</h1>
          <p className="break-all text-sm text-[#4F5A56]">
            Signed in as <strong className="text-[#202725]">{user.email ?? "unknown email"}</strong>
          </p>
        </div>
        {organizations.length > 0 ? (
          <Link href="/onboarding" className={buttonVariants({ variant: "primary", size: "sm" })}>
            + Create organization
          </Link>
        ) : null}
      </header>

      {params.signOutError ? (
        <FormAlert tone="error">We could not sign you out. Check your connection and try again.</FormAlert>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Your organizations</CardTitle>
          <CardDescription>
            Select a workspace to manage lots, transformations, custody transfers, and team members.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {failed ? (
            <FormAlert tone="error">Your organizations could not be loaded. Refresh the page to try again.</FormAlert>
          ) : organizations.length === 0 ? (
            <EmptyState
              badge="No Memberships"
              title="No organization workspace yet"
              description="Create an organization to become its Owner, or ask an existing Owner to share an invitation link for this email address."
              action={
                <Link href="/onboarding" className={buttonVariants()}>
                  Create your organization
                </Link>
              }
            />
          ) : (
            <ul className="divide-y divide-[#EAE4D5]">
              {organizations.map((organization) => (
                <li key={organization.id}>
                  <Link
                    href={`/org/${organization.id}`}
                    className="group flex flex-wrap items-center justify-between gap-3 py-4 transition-colors hover:bg-[#F7F3E9]/60 -mx-2 px-2 rounded-lg"
                  >
                    <div className="min-w-0">
                      <span className="block break-words text-base font-medium text-[#202725] transition-colors group-hover:text-[#143D32]">
                        {organization.name}
                      </span>
                      <span className="mt-0.5 block font-mono text-xs text-[#66726E]">
                        Open workspace →
                      </span>
                    </div>
                    <span className="flex flex-wrap items-center gap-2">
                      <RoleBadge role={organization.role} />
                      <VerificationStatusBadge status={organization.verificationStatus} />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </PageContainer>
  );
}
