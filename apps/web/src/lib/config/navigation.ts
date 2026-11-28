import type { NavigationItem } from "@/lib/types/domain";

export const PUBLIC_NAV_ITEMS: readonly NavigationItem[] = [
  { id: "overview", label: "Overview", href: "/" },
  { id: "workflow", label: "How It Works", href: "/#workflow" },
  { id: "commodities", label: "Commodities", href: "/#commodities" },
  { id: "foundation", label: "UI Foundation", href: "/#ui-foundation" },
];

export function getOrganizationNavItems(orgId: string): NavigationItem[] {
  const base = `/org/${orgId}`;
  return [
    { id: "overview", label: "Overview", href: base },
    { id: "batches", label: "Batches", href: `${base}/batches`, disabled: true },
    { id: "transform", label: "Transform (2-to-1)", href: `${base}/transform`, disabled: true },
    { id: "transfers", label: "Custody Transfers", href: `${base}/transfers`, disabled: true },
    { id: "sales", label: "Sales & Payments", href: `${base}/sales`, disabled: true },
    { id: "audits", label: "AI Audits", href: `${base}/audits`, disabled: true },
    { id: "settings", label: "Org Settings", href: `${base}/settings`, disabled: true },
  ];
}

export const ADMIN_NAV_ITEMS: readonly NavigationItem[] = [
  { id: "overview", label: "Admin Overview", href: "/admin" },
  { id: "org-queue", label: "Org Verification Queue", href: "/admin/organizations", disabled: true },
  { id: "bank-queue", label: "Bank & Fee Review", href: "/admin/bank-reviews", disabled: true },
  { id: "audit-log", label: "Admin Audit Log", href: "/admin/audit-log", disabled: true },
  { id: "fees", label: "Fee Configuration", href: "/admin/fees", disabled: true },
];
