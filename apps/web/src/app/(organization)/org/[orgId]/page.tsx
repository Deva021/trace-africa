import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageContainer } from "@/components/layouts/page-container";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Eyebrow } from "@/components/ui/eyebrow";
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
import { WorkspaceGuidePanel } from "@/features/organizations/components/workspace-guide-panel";
import { getOrganization, requireOrganizationPermission } from "@/features/organizations/server/memberships";
import { loadWorkspaceGuide } from "@/features/organizations/server/workspace-guide";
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
  const [members, pendingInvitations, guide] = await Promise.all([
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
    loadWorkspaceGuide(orgId, role, organization.verification_status === "verified"),
  ]);

  const verification = toOrganizationVerificationStatus(organization.verification_status);
  const roleCounts = Object.fromEntries(
    ORGANIZATION_ROLES.map((r) => [r, (members.data ?? []).filter((m) => m.role === r).length]),
  ) as Record<(typeof ORGANIZATION_ROLES)[number], number>;
  // Banners only confirm facts that are true for this user and organization.
  const showCreated = query.created === "1" && organization.created_by === user.id;
  const showJoined = query.joined === "1";

  const quickActions = [
    {
      step: "01",
      title: "Source Lots",
      desc: "Record coffee or mineral lots with private evidence, then publish them on Solana.",
      href: `/org/${orgId}/batches`,
    },
    {
      step: "02",
      title: "Transform (2 → 1)",
      desc: "Blend or process two lots into one new lot. Both origins stay on its passport.",
      href: `/org/${orgId}/transform`,
    },
    {
      step: "03",
      title: "Custody Transfers",
      desc: "Hand a lot to a partner, or accept one handed to you. Custody moves when they sign.",
      href: `/org/${orgId}/transfers`,
    },
    {
      step: "04",
      title: "Sales & Payments",
      desc: "Send an offer to a verified buyer. Get paid in SOL or by bank transfer.",
      href: `/org/${orgId}/sales`,
    },
    {
      step: "05",
      title: "Supply-chain Audits",
      desc: "Check a lot's record, quantities and origins against Solana in one click.",
      href: `/org/${orgId}/audits`,
    },
  ] as const;

  return (
    <PageContainer width="wide">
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

      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[#DDD5C3] pb-6">
        <div className="min-w-0 space-y-2">
          <Eyebrow tone="copper">Organization Workspace</Eyebrow>
          <h1 className="break-words text-3xl font-medium tracking-[-0.03em] text-[#202725]">
            {organization.name}
          </h1>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <RoleBadge role={role} />
            <VerificationStatusBadge status={verification} />
          </div>
        </div>
        {canManageMembers ? (
          <div className="flex flex-wrap gap-2">
            <Link href={`/org/${orgId}/verification`} className={buttonVariants({ variant: "secondary", size: "sm" })}>
              Verification
            </Link>
            <Link href={`/org/${orgId}/members`} className={buttonVariants({ size: "sm" })}>
              Manage members
            </Link>
            <Link href={`/org/${orgId}/settings`} className={buttonVariants({ variant: "outline", size: "sm" })}>
              Edit profile
            </Link>
          </div>
        ) : (
          <Link href={`/org/${orgId}/verification`} className={buttonVariants({ variant: "outline", size: "sm" })}>
            Verification status
          </Link>
        )}
      </header>

      <WorkspaceGuidePanel {...guide} />

      {/* Traceability Workflow Quick Links */}
      <section aria-label="Workspace operations">
        <div className="mb-3 flex items-center justify-between">
          <p className="font-mono text-[11px] font-medium uppercase tracking-[0.09em] text-[#4F5A56]">
            What you can do
          </p>
        </div>
        <div className="grid divide-y divide-[#DDD5C3] overflow-hidden rounded-xl border border-[#DDD5C3] bg-[#FCFBF7] sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-5 lg:divide-x">
          {quickActions.map((item, idx) => (
            <Link
              key={item.step}
              href={item.href}
              className={`group flex flex-col justify-between p-5 transition-colors hover:bg-[#F7F3E9]/70 ${
                idx < 4 ? "sm:border-b sm:border-[#DDD5C3] lg:border-b-0" : ""
              } ${idx % 2 === 0 ? "sm:border-r sm:border-[#DDD5C3] lg:border-r-0" : ""}`}
            >
              <div>
                <span className="font-mono text-xs font-medium text-[#C4965A]">{item.step}</span>
                <h2 className="mt-2 text-base font-semibold tracking-[-0.02em] text-[#202725] transition-colors group-hover:text-[#143D32]">
                  {item.title}
                </h2>
                <p className="mt-1.5 text-xs leading-relaxed text-[#4F5A56]">{item.desc}</p>
              </div>
              <span className="mt-4 inline-flex items-center font-mono text-[11px] font-medium text-[#143D32]">
                Open <span className="ml-1 transition-transform duration-150 group-hover:translate-x-0.5">→</span>
              </span>
            </Link>
          ))}
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Organization identity</CardTitle>
            <CardDescription>Details recorded for this organization.</CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-1 gap-x-4 gap-y-3 text-sm sm:grid-cols-[minmax(0,10rem)_1fr]">
              <dt className="text-[#4F5A56]">Legal name</dt>
              <dd className="break-words font-medium text-[#202725]">{organization.legal_name ?? "Not provided"}</dd>
              <dt className="text-[#4F5A56]">Country</dt>
              <dd className="text-[#202725]">{countryName(organization.country_code) ?? "Not provided"}</dd>
              <dt className="text-[#4F5A56]">Registration no.</dt>
              <dd className="break-words font-mono text-xs text-[#202725]">
                {organization.registration_number ?? "Not provided"}
              </dd>
              <dt className="text-[#4F5A56]">Verification</dt>
              <dd className="text-[#202725]">{ORGANIZATION_VERIFICATION_META[verification].description}</dd>
              <dt className="text-[#4F5A56]">Status</dt>
              <dd className="text-[#202725]">{ORGANIZATION_LIFECYCLE_LABELS[organization.lifecycle_status]}</dd>
              <dt className="text-[#4F5A56]">Created</dt>
              <dd className="text-[#202725]">{formatDate(organization.created_at)}</dd>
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
              <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#4F5A56]">Members</p>
              {members.error ? (
                <p className="mt-1 text-sm text-[#B91C1C]">The member summary could not be loaded.</p>
              ) : (
                <ul className="mt-2.5 flex flex-wrap gap-2 text-sm">
                  {ORGANIZATION_ROLES.map((r) => (
                    <li
                      key={r}
                      className="rounded-md border border-[#DDD5C3] bg-white px-3 py-1.5"
                    >
                      <span className="font-mono font-semibold text-[#143D32]">{roleCounts[r]}</span>{" "}
                      <span className="text-[#4F5A56]">
                        {ORGANIZATION_ROLE_LABELS[r]}
                        {roleCounts[r] === 1 ? "" : "s"}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {pendingInvitations && !pendingInvitations.error ? (
                <p className="mt-2.5 text-xs text-[#66726E]">
                  {pendingInvitations.count ?? 0} pending invitation{pendingInvitations.count === 1 ? "" : "s"}
                </p>
              ) : null}
            </div>
            <div className="rounded-lg border border-[#DFCCA8] bg-[#FBF4E6] p-3.5 text-xs leading-relaxed text-[#8C6330]">
              Your web role controls what you can do in this workspace. On-chain actions additionally require the
              organization&apos;s bound Solana authority wallet; no wallet is needed for membership management.
            </div>
          </CardContent>
        </Card>
      </div>
    </PageContainer>
  );
}
