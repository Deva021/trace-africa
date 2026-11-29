import { notFound } from "next/navigation";
import { cache } from "react";
import { z } from "zod";
import { getAuthenticatedUser, requireUser, type AuthenticatedUser } from "@/features/auth/server/session";
import { PROGRAM_ID, SOLANA_CLUSTER } from "@/lib/solana/config";
import type { Database } from "@/lib/supabase/database.types";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { OrganizationSummary, TypedActionError } from "@/lib/types/domain";
import { hasOrganizationPermission, rolesWithPermission, type OrganizationPermission } from "../permissions";
import { toOrganizationVerificationStatus } from "../verification-status";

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
 * Organizations the signed-in user can switch to, read from the database on every
 * request (never from cookies or client state). Empty when signed out.
 */
export const listMyOrganizations = cache(async (): Promise<{ organizations: OrganizationSummary[]; failed: boolean }> => {
  const user = await getAuthenticatedUser();
  if (!user) {
    return { organizations: [], failed: false };
  }
  const { data, error } = await listMyActiveMemberships(user.id);
  if (error) {
    return { organizations: [], failed: true };
  }
  const organizations = (data ?? []).flatMap((membership): OrganizationSummary[] =>
    membership.organization
      ? [
          {
            id: membership.organization.id,
            name: membership.organization.name,
            role: membership.role,
            verificationStatus: toOrganizationVerificationStatus(membership.organization.verification_status),
          },
        ]
      : [],
  );
  return { organizations, failed: false };
});

/** The caller's active role in one organization, or null. Cached per request. */
const getMyActiveRole = cache(async (userId: string, organizationId: string): Promise<OrganizationRole | null> => {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("organization_members")
    .select("role")
    .eq("organization_id", organizationId)
    .eq("user_id", userId)
    .eq("status", "active")
    .maybeSingle();
  if (error) {
    throw new Error("Could not verify organization membership.");
  }
  return data?.role ?? null;
});

/**
 * Server-side authorization gate for organization routes. Membership is checked
 * per organization through RLS, so a role in one organization never authorizes
 * another; suspended and removed memberships grant nothing. Responds 404 rather
 * than 403 so organization ids cannot be probed.
 */
export async function requireOrganizationRole(
  organizationId: string,
  allowedRoles: readonly OrganizationRole[],
  returnTo: string,
): Promise<{ user: AuthenticatedUser; role: OrganizationRole }> {
  const user = await requireUser(returnTo);
  if (!organizationIdSchema.safeParse(organizationId).success) {
    notFound();
  }
  const role = await getMyActiveRole(user.id, organizationId);
  if (!role || !allowedRoles.includes(role)) {
    notFound();
  }
  return { user, role };
}

/** Route gate by permission name (see ../permissions.ts) instead of a role list. */
export function requireOrganizationPermission(organizationId: string, permission: OrganizationPermission, returnTo: string) {
  return requireOrganizationRole(organizationId, rolesWithPermission(permission), returnTo);
}

export type OrganizationActionAuthorization =
  | {
      ok: true;
      user: AuthenticatedUser;
      role: OrganizationRole;
      organizationId: string;
      supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>;
    }
  | { ok: false; error: TypedActionError };

/**
 * Authorization for Server Actions, which are reachable by direct POST requests.
 * Re-reads the caller's identity and current membership for the target
 * organization on every call; never trusts roles or ids held by the browser.
 * Returns a typed error instead of redirecting so forms can display it.
 */
export async function authorizeOrganizationAction(
  organizationId: unknown,
  permission: OrganizationPermission,
): Promise<OrganizationActionAuthorization> {
  const user = await getAuthenticatedUser();
  if (!user) {
    return { ok: false, error: { code: "UNAUTHORIZED", message: "Your session has ended. Sign in again to continue." } };
  }
  const parsed = organizationIdSchema.safeParse(organizationId);
  if (!parsed.success) {
    return { ok: false, error: { code: "NOT_FOUND", message: "Organization not found, or you no longer have access to it." } };
  }
  let role: OrganizationRole | null;
  try {
    role = await getMyActiveRole(user.id, parsed.data);
  } catch {
    return { ok: false, error: { code: "INTERNAL_ERROR", message: "Your access could not be verified. Try again.", retryable: true } };
  }
  if (!role) {
    return { ok: false, error: { code: "NOT_FOUND", message: "Organization not found, or you no longer have access to it." } };
  }
  if (!hasOrganizationPermission(role, permission)) {
    return { ok: false, error: { code: "FORBIDDEN", message: "Your role in this organization does not allow this action." } };
  }
  return { ok: true, user, role, organizationId: parsed.data, supabase: await createSupabaseServerClient() };
}

/** Organization profile visible to the caller through RLS. Cached per request. */
export const getOrganization = cache(async (organizationId: string) => {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("organizations")
    .select("id, name, legal_name, country_code, registration_number, verification_status, lifecycle_status, created_by, created_at")
    .eq("id", organizationId)
    .maybeSingle();
  if (error) {
    throw new Error("Could not load the organization.");
  }
  return data;
});

/** Loads the active Devnet signing wallet and reconciled on-chain state for an organization. */
export const getOrganizationWalletAndSync = cache(async (organizationId: string) => {
  const supabase = await createSupabaseServerClient();
  const [walletRes, syncRes] = await Promise.all([
    supabase
      .from("organization_wallets")
      .select("id, wallet_address, cluster, authority_status, verified_at")
      .eq("organization_id", organizationId)
      .eq("cluster", SOLANA_CLUSTER)
      .eq("authority_status", "active")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from("organization_onchain_syncs")
      .select("authority_wallet, onchain_verification_status, onchain_is_active, last_tx_signature, reconciled_at, program_id")
      .eq("organization_id", organizationId)
      .eq("cluster", SOLANA_CLUSTER)
      .maybeSingle(),
  ]);

  const activeWallet = walletRes.data ?? null;
  const syncRow =
    syncRes.data && syncRes.data.program_id === PROGRAM_ID.toBase58() ? syncRes.data : null;

  return { activeWallet, syncRow };
});
