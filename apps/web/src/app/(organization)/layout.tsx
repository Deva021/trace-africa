import { OrganizationShell } from "@/components/layouts/organization-shell";
import { getAuthenticatedUser } from "@/features/auth/server/session";

export default async function OrganizationLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const user = await getAuthenticatedUser();
  return (
    <OrganizationShell user={user ? { email: user.email } : null}>
      {children}
    </OrganizationShell>
  );
}
