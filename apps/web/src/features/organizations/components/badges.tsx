import { Badge } from "@/components/ui/badge";
import type { Database } from "@/lib/supabase/database.types";
import type { OrgRole, OrganizationVerificationStatus } from "@/lib/types/domain";
import { ORGANIZATION_ROLE_LABELS } from "../permissions";
import { ORGANIZATION_VERIFICATION_META } from "../verification-status";

export function VerificationStatusBadge({ status }: { status: OrganizationVerificationStatus }) {
  const meta = ORGANIZATION_VERIFICATION_META[status];
  return (
    <Badge variant={meta.variant} dot title={meta.description}>
      {meta.label}
    </Badge>
  );
}

export function RoleBadge({ role }: { role: OrgRole }) {
  return <Badge variant={role === "owner" ? "confirmed" : "neutral"}>{ORGANIZATION_ROLE_LABELS[role]}</Badge>;
}

type MembershipStatus = Database["public"]["Enums"]["membership_status"];

export function MembershipStatusBadge({ status }: { status: MembershipStatus }) {
  if (status === "active") return <Badge variant="available">Active</Badge>;
  if (status === "suspended") return <Badge variant="pending">Suspended</Badge>;
  return <Badge variant="locked">Removed</Badge>;
}

export type InvitationState = "pending" | "expired" | "accepted" | "revoked";

export function InvitationStateBadge({ state }: { state: InvitationState }) {
  const meta = {
    pending: { label: "Pending", variant: "pending" as const },
    expired: { label: "Expired", variant: "locked" as const },
    accepted: { label: "Accepted", variant: "available" as const },
    revoked: { label: "Revoked", variant: "danger" as const },
  }[state];
  return <Badge variant={meta.variant}>{meta.label}</Badge>;
}
