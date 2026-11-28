import { OrganizationShell } from "@/components/layouts/organization-shell";
import { listMyOrganizations } from "@/features/organizations/server/memberships";

/**
 * One shell for /account, /onboarding and /org/[orgId]/*. The switcher data is the
 * signed-in user's active memberships, read on the server through RLS. It only
 * drives navigation; every page still authorizes its own organization id.
 */
export default async function OrganizationLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const { organizations } = await listMyOrganizations();
  return <OrganizationShell organizations={organizations}>{children}</OrganizationShell>;
}
