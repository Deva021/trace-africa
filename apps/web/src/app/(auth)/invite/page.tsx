import type { Metadata } from "next";
import { AuthCard, SupabaseNotConfigured } from "@/features/auth/components/auth-card";
import { getAuthenticatedUser } from "@/features/auth/server/session";
import { AcceptInvitation } from "@/features/organizations/components/accept-invitation";
import { readSupabasePublicEnv } from "@/lib/config/supabase-env";

export const metadata: Metadata = {
  title: "Organization invitation",
  referrer: "no-referrer",
  robots: { index: false, follow: false },
};

/**
 * Invitation landing page. The token arrives in the URL fragment, which never
 * reaches the server; the client component reads it and the invitee explicitly
 * accepts through a Server Action.
 */
export default async function InvitationPage() {
  if (!readSupabasePublicEnv()) {
    return (
      <AuthCard title="Organization invitation" subtitle="Join an organization on TraceAfrica.">
        <SupabaseNotConfigured />
      </AuthCard>
    );
  }
  const user = await getAuthenticatedUser();
  return (
    <AuthCard title="Organization invitation" subtitle="Join an organization on TraceAfrica.">
      <AcceptInvitation signedIn={Boolean(user)} email={user?.email ?? null} />
    </AuthCard>
  );
}
