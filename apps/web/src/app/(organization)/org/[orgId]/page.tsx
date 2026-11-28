import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/states";
import { FormAlert } from "@/features/auth/components/auth-field";
import { RoleBadge, VerificationStatusBadge } from "@/features/organizations/components/badges";
import { countryName } from "@/features/organizations/countries";
import { formatDate } from "@/features/organizations/format";
import {
  hasOrganizationPermission,
  ORGANIZATION_ROLE_DESCRIPTIONS,
  ORGANIZATION_ROLE_LABELS,
  ORGANIZATION_ROLES,
} from "@/features/organizations/permissions";
import { getOrganization, requireOrganizationPermission } from "@/features/organizations/server/memberships";
import {
  ORGANIZATION_LIFECYCLE_LABELS,
  ORGANIZATION_VERIFICATION_META,
  toOrganizationVerificationStatus,
} from "@/features/organizations/verification-status";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Organization workspace" };

type Props = {
  params: Promise<{ orgId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function OrganizationHome({ params, searchParams }: Props) {
  const { orgId } = await params;
  const { user, role } = await requireOrganizationPermission(orgId, "workspace.view", `/org/${orgId}`);
  const query = await searchParams;

  const organization = await getOrganization(orgId);
  if (!organization) {
    notFound();
  }

  const supabase = await createSupabaseServerClient();
  const canManageMembers = hasOrganizationPermission(role, "members.manage");
  const [members, pendingInvitations] = await Promise.all([
    supabase.from("organization_members").select("role").eq("organization_id", orgId).eq("status", "active"),
    canManageMembers
      ? supabase
          .from("organization_invitations")
          .select("id", { count: "exact", head: true })
          .eq("organization_id", orgId)
          .is("accepted_at", null)
          .is("revoked_at", null)
          .gt("expires_at", new Date().toISOString())
      : Promise.resolve(null),
  ]);

  const verification = toOrganizationVerificationStatus(organization.verification_status);
  const roleCounts = Object.fromEntries(
    ORGANIZATION_ROLES.map((r) => [r, (members.data ?? []).filter((m) => m.role === r).length]),
  ) as Record<(typeof ORGANIZATION_ROLES)[number], number>;
  // Banners only confirm facts that are true for this user and organization.
  const showCreated = query.created === "1" && organization.created_by === user.id;
  const showJoined = query.joined === "1";

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      {showCreated ? (
        <FormAlert tone="success">
          <strong>{organization.name}</strong> was created and you are its Owner. Invite your team from Members &amp;
          Invitations.
        </FormAlert>
      ) : null}
      {showJoined ? (
        <FormAlert tone="success">
          You joined <strong>{organization.name}</strong> as {ORGANIZATION_ROLE_LABELS[role]}.
        </FormAlert>
      ) : null}
      {organization.lifecycle_status !== "active" ? (
        <FormAlert tone="info">
          This organization is {ORGANIZATION_LIFECYCLE_LABELS[organization.lifecycle_status].toLowerCase()}. Membership
          changes are paused.
        </FormAlert>
      ) : null}

      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#546869]">Organization workspace</p>
          <h1 className="mt-1 break-words text-3xl font-bold tracking-tight text-[#102325]">{organization.name}</h1>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <RoleBadge role={role} />
            <VerificationStatusBadge status={verification} />
          </div>
        </div>
        {canManageMembers ? (
          <div className="flex flex-wrap gap-2">
            <Link href={`/org/${orgId}/verification`} className={buttonVariants({ variant: "secondary" })}>
              Verification
            </Link>
            <Link href={`/org/${orgId}/members`} className={buttonVariants()}>
              Manage members
            </Link>
            <Link href={`/org/${orgId}/settings`} className={buttonVariants({ variant: "outline" })}>
              Edit profile
            </Link>
          </div>
        ) : (
          <Link href={`/org/${orgId}/verification`} className={buttonVariants({ variant: "outline" })}>
            Verification status
          </Link>
        )}
      </header>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Organization identity</CardTitle>
            <CardDescription>Details recorded for this organization.</CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-1 gap-x-4 gap-y-3 text-sm sm:grid-cols-[minmax(0,10rem)_1fr]">
              <dt className="text-[#546869]">Legal name</dt>
              <dd className="break-words text-[#102325]">{organization.legal_name ?? "Not provided"}</dd>
              <dt className="text-[#546869]">Country</dt>
              <dd className="text-[#102325]">{countryName(organization.country_code) ?? "Not provided"}</dd>
              <dt className="text-[#546869]">Registration no.</dt>
              <dd className="break-words text-[#102325]">{organization.registration_number ?? "Not provided"}</dd>
              <dt className="text-[#546869]">Verification</dt>
              <dd className="text-[#102325]">{ORGANIZATION_VERIFICATION_META[verification].description}</dd>
              <dt className="text-[#546869]">Status</dt>
              <dd className="text-[#102325]">{ORGANIZATION_LIFECYCLE_LABELS[organization.lifecycle_status]}</dd>
              <dt className="text-[#546869]">Created</dt>
              <dd className="text-[#102325]">{formatDate(organization.created_at)}</dd>
            </dl>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Your access</CardTitle>
            <CardDescription>{ORGANIZATION_ROLE_DESCRIPTIONS[role]}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <p className="text-sm font-medium text-[#102325]">Members</p>
              {members.error ? (
                <p className="mt-1 text-sm text-[#b91c1c]">The member summary could not be loaded.</p>
              ) : (
                <ul className="mt-2 flex flex-wrap gap-2 text-sm">
                  {ORGANIZATION_ROLES.map((r) => (
                    <li key={r} className="rounded-lg border border-[#dce4e0] px-3 py-1.5">
                      <span className="font-semibold">{roleCounts[r]}</span>{" "}
                      <span className="text-[#4a5d5e]">{ORGANIZATION_ROLE_LABELS[r]}{roleCounts[r] === 1 ? "" : "s"}</span>
                    </li>
                  ))}
                </ul>
              )}
              {pendingInvitations && !pendingInvitations.error ? (
                <p className="mt-2 text-xs text-[#546869]">
                  {pendingInvitations.count ?? 0} pending invitation{pendingInvitations.count === 1 ? "" : "s"}
                </p>
              ) : null}
            </div>
            <div className="rounded-lg border border-[#e2d4be] bg-[#faf5ec] p-3 text-xs text-[#6d491d]">
              Your web role controls what you can do in this workspace. On-chain actions will additionally require the
              organization&apos;s bound Solana authority wallet; no wallet is needed for membership management.
            </div>
          </CardContent>
        </Card>
      </div>

      <EmptyState
        badge="Coming in later tasks"
        title="Traceability modules are not available yet"
        description="Batch registration, transformations, custody transfers, sales and AI audits will appear here once they are built. No traceability records exist for this organization yet."
      />
    </div>
  );
}
