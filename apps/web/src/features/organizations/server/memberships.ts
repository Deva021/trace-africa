import { notFound } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/features/auth/server/session";
import type { Database } from "@/lib/supabase/database.types";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type OrganizationRole = Database["public"]["Enums"]["organization_role"];

const organizationIdSchema = z.uuid();

/**
 * The signed-in user's active memberships. Row Level Security limits the result to
 * the caller's own organizations; the user_id filter only narrows it to "mine".
 */
export async function listMyActiveMemberships(userId: string) {
  const supabase = await createSupabaseServerClient();
  return supabase
    .from("organization_members")
    .select("id, role, organization:organizations (id, name, verification_status, lifecycle_status)")
    .eq("user_id", userId)
    .eq("status", "active")
    .order("created_at", { ascending: true });
}

/**
 * Server-side authorization gate for organization routes and actions (for T1.4).
 * Membership is checked per organization through RLS, so a role in one
 * organization never authorizes another. Responds 404 rather than 403 so
 * organization ids cannot be probed.
 */
export async function requireOrganizationRole(organizationId: string, allowedRoles: readonly OrganizationRole[], returnTo: string) {
  const user = await requireUser(returnTo);
  if (!organizationIdSchema.safeParse(organizationId).success) {
    notFound();
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("organization_members")
    .select("role")
    .eq("organization_id", organizationId)
    .eq("user_id", user.id)
    .eq("status", "active")
    .maybeSingle();

  if (error) {
    throw new Error("Could not verify organization membership.");
  }
  if (!data || !allowedRoles.includes(data.role)) {
    notFound();
  }
  return { user, role: data.role };
}
