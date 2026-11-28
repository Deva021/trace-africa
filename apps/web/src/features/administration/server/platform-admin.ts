import { notFound } from "next/navigation";
import { requireUser } from "@/features/auth/server/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Server-side gate for the platform admin area (for T1.5). Admin status comes only
 * from public.platform_admins, which no client role can write. It never comes from
 * user metadata, email addresses or organization roles. Non-admins get a 404.
 */
export async function requirePlatformAdmin(returnTo: string) {
  const user = await requireUser(returnTo);
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("platform_admins")
    .select("user_id")
    .eq("user_id", user.id)
    .is("revoked_at", null)
    .maybeSingle();

  if (error) {
    throw new Error("Could not verify platform administrator status.");
  }
  if (!data) {
    notFound();
  }
  return user;
}
