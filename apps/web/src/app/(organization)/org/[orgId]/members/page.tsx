import type { Metadata } from "next";
import Link from "next/link";
import { PageContainer } from "@/components/layouts/page-container";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Eyebrow } from "@/components/ui/eyebrow";
import { FormAlert } from "@/features/auth/components/auth-field";
import {
  InvitationStateBadge,
  MembershipStatusBadge,
  RoleBadge,
  type InvitationState,
} from "@/features/organizations/components/badges";
import { RenewInvitationButton, RevokeInvitationButton } from "@/features/organizations/components/invitation-row-actions";
import { InviteMemberForm } from "@/features/organizations/components/invite-member-form";
import { MemberRowActions } from "@/features/organizations/components/member-row-actions";
import { formatDate, formatDateTime } from "@/features/organizations/format";
import { getOrganization, requireOrganizationPermission } from "@/features/organizations/server/memberships";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Members & invitations" };

function invitationState(
  invitation: { accepted_at: string | null; revoked_at: string | null; expires_at: string },
  now: number,
): InvitationState {
  if (invitation.revoked_at) return "revoked";
  if (invitation.accepted_at) return "accepted";
  return new Date(invitation.expires_at).getTime() <= now ? "expired" : "pending";
}

export default async function OrganizationMembersPage({ params }: { params: Promise<{ orgId: string }> }) {
  const { orgId } = await params;
  // Owners only. Editors and Viewers get the same 404 as non-members.
  await requireOrganizationPermission(orgId, "members.manage", `/org/${orgId}/members`);
  const organization = await getOrganization(orgId);

  const supabase = await createSupabaseServerClient();
  const [membersResult, invitationsResult] = await Promise.all([
    supabase.rpc("list_organization_members", { p_organization_id: orgId }),
    supabase
      .from("organization_invitations")
      .select("id, email, role, invited_by, created_at, expires_at, accepted_at, revoked_at")
      .eq("organization_id", orgId)
      .order("created_at", { ascending: false })
      .limit(50),
  ]);

  const members = membersResult.data ?? [];
  const labelFor = (userId: string | null) => {
    const member = members.find((m) => m.user_id === userId);
    return member ? (member.display_name ?? member.email ?? "Member") : "Former member";
  };
  // Server render time is the reference for "expired"; the database re-checks on use.
  // eslint-disable-next-line react-hooks/purity
  const now = Date.now();
  const invitations = (invitationsResult.data ?? []).map((invitation) => ({
    ...invitation,
    state: invitationState(invitation, now),
  }));
  const open = invitations.filter((i) => i.state === "pending" || i.state === "expired");
  const history = invitations.filter((i) => i.state === "accepted" || i.state === "revoked").slice(0, 20);

  return (
    <PageContainer width="wide">
      <header className="space-y-2 border-b border-[#DDD5C3] pb-6">
        <Link
          href={`/org/${orgId}`}
          className="text-sm font-medium text-[#143D32] underline-offset-4 hover:underline"
        >
          ← {organization?.name ?? "Organization"}
        </Link>
        <div className="pt-1">
          <Eyebrow tone="copper">Access Control</Eyebrow>
        </div>
        <h1 className="pt-1 text-3xl font-medium tracking-[-0.03em] text-[#202725]">
          Members &amp; invitations
        </h1>
        <p className="text-sm text-[#4F5A56]">
          Only Owners can see this page. People join only by accepting an invitation with their own verified email.
        </p>
      </header>

      <Card>
        <CardHeader>
          <CardTitle>Invite a member</CardTitle>
          <CardDescription>
            Creates a single-use link that expires in 7 days. Email delivery is not set up yet, so you share the link
            yourself.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <InviteMemberForm organizationId={orgId} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Members</CardTitle>
          <CardDescription>Active and suspended members. Suspended members cannot open the workspace.</CardDescription>
        </CardHeader>
        <CardContent>
          {membersResult.error ? (
            <FormAlert tone="error">Members could not be loaded. Refresh the page to try again.</FormAlert>
          ) : (
            <ul className="divide-y divide-[#EAE4D5]">
              {members.map((member) => {
                const label = member.display_name ?? member.email ?? "Member";
                return (
                  <li key={member.membership_id} className="flex flex-col gap-3 py-4 lg:flex-row lg:items-start lg:justify-between">
                    <div className="min-w-0">
                      <p className="break-words font-medium text-[#202725]">
                        {label}
                        {member.is_self ? <span className="ml-2 text-xs font-normal text-[#66726E]">(you)</span> : null}
                      </p>
                      {member.display_name && member.email ? (
                        <p className="break-all text-xs text-[#66726E]">{member.email}</p>
                      ) : null}
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <RoleBadge role={member.member_role} />
                        <MembershipStatusBadge status={member.member_status} />
                        <span className="text-xs text-[#66726E]">Joined {formatDate(member.joined_at)}</span>
                      </div>
                    </div>
                    {member.member_status === "removed" ? null : (
                      <MemberRowActions
                        organizationId={orgId}
                        membershipId={member.membership_id}
                        memberLabel={label}
                        role={member.member_role}
                        status={member.member_status}
                        isSelf={member.is_self}
                      />
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Open invitations</CardTitle>
          <CardDescription>
            Revoke a link you no longer want used. For an expired invitation, create a new link; inviting the same email
            again also replaces its previous link.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {invitationsResult.error ? (
            <FormAlert tone="error">Invitations could not be loaded. Refresh the page to try again.</FormAlert>
          ) : open.length === 0 ? (
            <p className="text-sm text-[#4F5A56]">No open invitations.</p>
          ) : (
            <ul className="divide-y divide-[#EAE4D5]">
              {open.map((invitation) => (
                <li key={invitation.id} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <p className="break-all font-medium text-[#202725]">{invitation.email}</p>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <RoleBadge role={invitation.role} />
                      <InvitationStateBadge state={invitation.state} />
                      <span className="text-xs text-[#66726E]">
                        {invitation.state === "pending" ? "Expires" : "Expired"} {formatDateTime(invitation.expires_at)} · invited by{" "}
                        {labelFor(invitation.invited_by)}
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-col items-start gap-2 sm:items-end">
                    {invitation.state === "pending" ? (
                      <RevokeInvitationButton organizationId={orgId} invitationId={invitation.id} />
                    ) : invitation.role === "owner" ? (
                      <span className="text-xs text-[#66726E]">Re-invite Owners with the form above.</span>
                    ) : (
                      <RenewInvitationButton organizationId={orgId} email={invitation.email} role={invitation.role} />
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {history.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Recent invitation history</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="divide-y divide-[#EAE4D5] text-sm">
              {history.map((invitation) => (
                <li key={invitation.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <span className="break-all text-[#202725]">{invitation.email}</span>
                  <span className="flex flex-wrap items-center gap-2">
                    <RoleBadge role={invitation.role} />
                    <InvitationStateBadge state={invitation.state} />
                    <span className="text-xs text-[#66726E]">
                      {formatDateTime(invitation.accepted_at ?? invitation.revoked_at ?? invitation.created_at)}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}
    </PageContainer>
  );
}
