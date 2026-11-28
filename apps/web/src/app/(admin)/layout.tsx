import { AdminShell } from "@/components/layouts/admin-shell";
import { SolanaWalletProvider } from "@/lib/solana/wallet-provider";

export default function AdminLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <AdminShell>
      <SolanaWalletProvider>{children}</SolanaWalletProvider>
    </AdminShell>
  );
}
