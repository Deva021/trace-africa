import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthCard, SupabaseNotConfigured } from "@/features/auth/components/auth-card";
import { RegisterForm } from "@/features/auth/components/register-form";
import { DEFAULT_AUTHENTICATED_PATH } from "@/features/auth/redirect";
import { getAuthenticatedUser } from "@/features/auth/server/session";
import { readSupabasePublicEnv } from "@/lib/config/supabase-env";

export const metadata: Metadata = { title: "Create account | TraceAfrica" };

export default async function RegisterPage() {
  if (!readSupabasePublicEnv()) {
    return (
      <AuthCard title="Create your account" subtitle="Register to create or join an organization.">
        <SupabaseNotConfigured />
      </AuthCard>
    );
  }

  if (await getAuthenticatedUser()) {
    redirect(DEFAULT_AUTHENTICATED_PATH);
  }

  return (
    <AuthCard title="Create your account" subtitle="Register to create or join an organization.">
      <RegisterForm />
    </AuthCard>
  );
}
