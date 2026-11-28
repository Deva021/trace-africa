import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthCard, SupabaseNotConfigured } from "@/features/auth/components/auth-card";
import { RegisterForm } from "@/features/auth/components/register-form";
import { safeRedirectPath } from "@/features/auth/redirect";
import { getAuthenticatedUser } from "@/features/auth/server/session";
import { readSupabasePublicEnv } from "@/lib/config/supabase-env";

export const metadata: Metadata = { title: "Create account" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function RegisterPage({ searchParams }: { searchParams: SearchParams }) {
  const next = safeRedirectPath((await searchParams).next);
  if (!readSupabasePublicEnv()) {
    return (
      <AuthCard title="Create your account" subtitle="Register to create or join an organization.">
        <SupabaseNotConfigured />
      </AuthCard>
    );
  }

  if (await getAuthenticatedUser()) {
    redirect(next);
  }

  return (
    <AuthCard title="Create your account" subtitle="Register to create or join an organization.">
      <RegisterForm next={next} />
    </AuthCard>
  );
}
