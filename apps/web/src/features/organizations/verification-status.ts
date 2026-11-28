import type { BadgeVariant } from "@/components/ui/badge";
import type { Database } from "@/lib/supabase/database.types";
import type { OrganizationVerificationStatus } from "@/lib/types/domain";

export type DbOrganizationVerificationStatus = Database["public"]["Enums"]["organization_verification_status"];
export type DbOrganizationLifecycleStatus = Database["public"]["Enums"]["organization_lifecycle_status"];

/**
 * The one mapping between the database verification enum and the UI domain status.
 * The database says `unverified`/`pending`; the product vocabulary says
 * `self_registered`/`pending_review`. Convert at the data boundary with this
 * function instead of casting.
 */
const DB_TO_DOMAIN: Record<DbOrganizationVerificationStatus, OrganizationVerificationStatus> = {
  unverified: "self_registered",
  pending: "pending_review",
  verified: "verified",
  rejected: "rejected",
  revoked: "revoked",
};

export function toOrganizationVerificationStatus(status: DbOrganizationVerificationStatus): OrganizationVerificationStatus {
  return DB_TO_DOMAIN[status];
}

export const ORGANIZATION_VERIFICATION_META: Record<
  OrganizationVerificationStatus,
  { label: string; variant: BadgeVariant; description: string }
> = {
  self_registered: {
    label: "Self-registered",
    variant: "draft",
    description: "The organization exists on TraceAfrica, but its identity has not been reviewed by the platform.",
  },
  pending_review: {
    label: "Verification pending",
    variant: "pending",
    description: "Verification evidence was submitted and is waiting for platform review.",
  },
  verified: {
    label: "Platform-verified",
    variant: "available",
    description: "TraceAfrica reviewed this organization's identity evidence.",
  },
  rejected: {
    label: "Verification rejected",
    variant: "danger",
    description: "The platform reviewed the submitted evidence and did not verify the organization.",
  },
  revoked: {
    label: "Verification revoked",
    variant: "danger",
    description: "A previous platform verification is no longer valid.",
  },
};

export const ORGANIZATION_LIFECYCLE_LABELS: Record<DbOrganizationLifecycleStatus, string> = {
  active: "Active",
  suspended: "Suspended by the platform",
  closed: "Closed",
};
