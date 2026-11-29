import { AdminShell } from "@/components/layouts/admin-shell";
import { authorizePlatformAdminAction } from "@/features/administration/server/platform-admin";
import { SolanaWalletProvider } from "@/lib/solana/wallet-provider";

export default async function AdminLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  // Pages enforce access themselves (requirePlatformAdmin -> 404). The layout only hides the
  // admin menu from non-admins so the "restricted" page does not advertise admin routes.
  const admin = await authorizePlatformAdminAction();
  return (
    <AdminShell showNav={admin.ok}>
      <SolanaWalletProvider>{children}</SolanaWalletProvider>
    </AdminShell>
  );
}
