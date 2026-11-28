import { requireOrganizationPermission } from "@/features/organizations/server/memberships";

/**
 * Tenant boundary for every /org/[orgId]/* route: signed-out users go to /login and
 * anyone without an active membership in this organization gets a 404. Pages
 * repeat the check with their own, stricter permission (layouts are not re-run on
 * every client navigation, so they must never be the only guard).
 */
export default async function OrganizationWorkspaceLayout({
  children,
  params,
}: Readonly<{ children: React.ReactNode; params: Promise<{ orgId: string }> }>) {
  const { orgId } = await params;
  await requireOrganizationPermission(orgId, "workspace.view", `/org/${orgId}`);
  return children;
}
