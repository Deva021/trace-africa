import { OrganizationShell } from "@/components/layouts/organization-shell";
import { getAuthenticatedUser } from "@/features/auth/server/session";
import { listMyOrganizations } from "@/features/organizations/server/memberships";
import { SolanaWalletProvider } from "@/lib/solana/wallet-provider";

/**
 * One shell for /account, /onboarding and /org/[orgId]/*. The switcher data is the
 * signed-in user's active memberships, read on the server through RLS. It only
 * drives navigation; every page still authorizes its own organization id.
 */
export default async function OrganizationLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const [user, { organizations }] = await Promise.all([
    getAuthenticatedUser(),
    listMyOrganizations(),
  ]);
  return (
    <OrganizationShell
      organizations={organizations}
      user={user ? { email: user.email } : null}
    >
      <SolanaWalletProvider>{children}</SolanaWalletProvider>
    </OrganizationShell>
  );
}
