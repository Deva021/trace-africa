import { hasOrganizationPermission } from "@/features/organizations/permissions";
import type { NavigationItem, OrgRole } from "@/lib/types/domain";

export const PUBLIC_NAV_ITEMS: readonly NavigationItem[] = [
  { id: "overview", label: "Overview", href: "/" },
  { id: "workflow", label: "How It Works", href: "/#workflow" },
  { id: "commodities", label: "Commodities", href: "/#commodities" },
  { id: "foundation", label: "UI Foundation", href: "/#ui-foundation" },
];

/**
 * Sidebar items for the organization portal. `orgId`/`role` come from the
 * server-verified membership list; with no active organization only account
 * links are usable. Role-gated items are hidden for roles that cannot use them,
 * but the routes themselves are still protected server-side.
 */
export function getOrganizationNavItems(orgId: string | null, role: OrgRole | null = null): NavigationItem[] {
  const base = orgId ? `/org/${orgId}` : "/account";
  const items: NavigationItem[] = [
    { id: "account", label: "Account & Organizations", href: "/account" },
    { id: "overview", label: "Overview", href: base, disabled: orgId === null },
    { id: "verification", label: "Verification & Evidence", href: `${base}/verification`, disabled: orgId === null },
  ];
  if (orgId && hasOrganizationPermission(role, "members.manage")) {
    items.push({ id: "members", label: "Members & Invitations", href: `${base}/members` });
  }
  if (orgId && hasOrganizationPermission(role, "organization.editIdentity")) {
    items.push({ id: "settings", label: "Organization Profile", href: `${base}/settings` });
  }
  items.push(
    // T2.1: source lots (coffee/mineral). Readable by every member; writes are gated per page and in RLS.
    { id: "batches", label: "Source Lots", href: `${base}/batches`, disabled: orgId === null || !hasOrganizationPermission(role, "organization.read") },
    { id: "transform", label: "Transform (2-to-1)", href: `${base}/transform`, disabled: orgId === null },
    { id: "transfers", label: "Custody Transfers", href: `${base}/transfers`, disabled: orgId === null },
    { id: "sales", label: "Sales & Payments", href: `${base}/sales`, disabled: orgId === null },
    { id: "audits", label: "Supply-chain Audits", href: `${base}/audits`, disabled: orgId === null },
  );
  return items;
}

export const ADMIN_NAV_ITEMS: readonly NavigationItem[] = [
  { id: "overview", label: "Admin Overview", href: "/admin" },
  { id: "org-queue", label: "Org Verification Queue", href: "/admin/organizations" },
  { id: "audit-log", label: "Admin Audit Log", href: "/admin/audit-log" },
  { id: "bank-queue", label: "Bank & Fee Review", href: "/admin/bank-reviews" },
  { id: "fees", label: "Fee Configuration", href: "/admin/fees", disabled: true },
];
