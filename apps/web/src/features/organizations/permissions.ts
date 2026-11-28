import type { OrgRole } from "@/lib/types/domain";

/**
 * Organization permission contract (T1.4). This is the single source of truth for
 * what each organization role may do in the web app. Server Actions and route
 * guards check it; PostgreSQL RLS and RPCs enforce the same rules independently,
 * so a hidden button is never the only protection.
 *
 * Deliberately absent: platform verification (platform admins only, T1.5) and
 * any Solana signing authority (requires the bound wallet, T1.6). No organization
 * role grants either.
 */
export const ORGANIZATION_ROLES = ["owner", "editor", "viewer"] as const satisfies readonly OrgRole[];

export const ORGANIZATION_PERMISSIONS = {
  /** Open the organization workspace. */
  "workspace.view": ["owner", "editor", "viewer"],
  /** Read organization data permitted by RLS. */
  "organization.read": ["owner", "editor", "viewer"],
  /** Create traceability drafts (batch module, T2.1/T2.2). */
  "traceability.draft.create": ["owner", "editor"],
  /** Edit traceability drafts (batch module, T2.1/T2.2). */
  "traceability.draft.edit": ["owner", "editor"],
  /** View and administer members, invitations and membership status. */
  "members.manage": ["owner"],
  /** Issue and revoke invitations. */
  "members.invite": ["owner"],
  /** Change another member's role. */
  "members.changeRole": ["owner"],
  /** Edit name, legal name, country and registration number. */
  "organization.editIdentity": ["owner"],
} as const satisfies Record<string, readonly OrgRole[]>;

export type OrganizationPermission = keyof typeof ORGANIZATION_PERMISSIONS;

export function isOrgRole(value: unknown): value is OrgRole {
  return typeof value === "string" && (ORGANIZATION_ROLES as readonly string[]).includes(value);
}

export function rolesWithPermission(permission: OrganizationPermission): readonly OrgRole[] {
  return ORGANIZATION_PERMISSIONS[permission];
}

/** True only for a known role that the permission explicitly lists. Unknown input is denied. */
export function hasOrganizationPermission(role: unknown, permission: OrganizationPermission): boolean {
  if (!isOrgRole(role) || !Object.hasOwn(ORGANIZATION_PERMISSIONS, permission)) {
    return false;
  }
  return (ORGANIZATION_PERMISSIONS[permission] as readonly OrgRole[]).includes(role);
}

export const ORGANIZATION_ROLE_LABELS: Record<OrgRole, string> = {
  owner: "Owner",
  editor: "Editor",
  viewer: "Viewer",
};

export const ORGANIZATION_ROLE_DESCRIPTIONS: Record<OrgRole, string> = {
  owner: "Manages members, invitations and the organization profile. Can create and edit traceability drafts.",
  editor: "Can create and edit traceability drafts when the batch module is available. Cannot manage members.",
  viewer: "Read-only access to the organization workspace.",
};
