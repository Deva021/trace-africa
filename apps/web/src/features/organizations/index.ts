export const FEATURE_ID = "organizations" as const;
export type {
  OrganizationSummary,
  OrganizationVerificationStatus,
  OrgRole,
} from "@/lib/types/domain";
export {
  hasOrganizationPermission,
  isOrgRole,
  ORGANIZATION_PERMISSIONS,
  ORGANIZATION_ROLES,
  rolesWithPermission,
  type OrganizationPermission,
} from "./permissions";
export { toOrganizationVerificationStatus } from "./verification-status";
