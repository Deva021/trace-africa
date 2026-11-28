import { PublicShell } from "@/components/layouts/public-shell";
import { getAuthenticatedUser } from "@/features/auth/server/session";

export default async function PublicLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const user = await getAuthenticatedUser();
  return (
    <PublicShell user={user ? { email: user.email } : null}>
      {children}
    </PublicShell>
  );
}
