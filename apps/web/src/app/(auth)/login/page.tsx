import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthCard, SupabaseNotConfigured } from "@/features/auth/components/auth-card";
import { FormAlert } from "@/features/auth/components/auth-field";
import { LoginForm } from "@/features/auth/components/login-form";
import { safeRedirectPath } from "@/features/auth/redirect";
import { getAuthenticatedUser } from "@/features/auth/server/session";
import { readSupabasePublicEnv } from "@/lib/config/supabase-env";

export const metadata: Metadata = { title: "Sign in | TraceAfrica" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function LoginPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const next = safeRedirectPath(params.next);

  if (!readSupabasePublicEnv()) {
    return (
      <AuthCard title="Sign in" subtitle="Access your organization workspace.">
        <SupabaseNotConfigured />
      </AuthCard>
    );
  }

  if (await getAuthenticatedUser()) {
    redirect(next);
  }

  return (
    <AuthCard title="Sign in" subtitle="Access your organization workspace.">
      <div className="space-y-5">
        {params.signedOut ? <FormAlert tone="success">You have been signed out.</FormAlert> : null}
        {params.error === "confirmation" ? (
          <FormAlert tone="error">That confirmation link is invalid or has expired. Sign in or register again.</FormAlert>
        ) : null}
        <LoginForm next={next} />
      </div>
    </AuthCard>
  );
}
