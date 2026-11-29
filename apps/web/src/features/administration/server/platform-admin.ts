import { notFound } from "next/navigation";
import { cache } from "react";
import { z } from "zod";
import { getAuthenticatedUser, requireUser, type AuthenticatedUser } from "@/features/auth/server/session";
import { PROGRAM_ID, SOLANA_CLUSTER } from "@/lib/solana/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/database.types";
import type { TypedActionError } from "@/lib/types/domain";

const uuidSchema = z.uuid();

export const EVIDENCE_BUCKET = "organization-evidence";
export const EVIDENCE_SIGNED_URL_TTL_SECONDS = 120;

export type VerificationEvidenceRow =
  Database["public"]["Tables"]["organization_verification_evidence"]["Row"];
export type VerificationHistoryRow =
  Database["public"]["Functions"]["list_organization_verification_history"]["Returns"][number];
export type AdminAuditLogRow =
  Database["public"]["Functions"]["admin_list_audit_logs"]["Returns"][number];

/**
 * Server-side gate for the platform admin area (T1.5). Admin status comes only
 * from public.platform_admins, which no client role can write. It never comes from
 * user metadata, email addresses or organization roles. Non-admins get a 404.
 */
export async function requirePlatformAdmin(returnTo: string): Promise<AuthenticatedUser> {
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

export type PlatformAdminActionAuth =
  | {
      ok: true;
      user: AuthenticatedUser;
      supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>;
    }
  | { ok: false; error: TypedActionError };

/**
 * Authorization for platform-admin Server Actions (reachable via direct POST).
 * Re-reads the caller's JWT claims and active public.platform_admins row on every call.
 */
export async function authorizePlatformAdminAction(): Promise<PlatformAdminActionAuth> {
  const user = await getAuthenticatedUser();
  if (!user) {
    return {
      ok: false,
      error: {
        code: "UNAUTHORIZED",
        message: "Your session has ended. Sign in again to continue.",
      },
    };
  }
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("platform_admins")
    .select("user_id")
    .eq("user_id", user.id)
    .is("revoked_at", null)
    .maybeSingle();

  if (error) {
    return {
      ok: false,
      error: {
        code: "INTERNAL_ERROR",
        message: "Could not verify platform administrator access. Try again.",
        retryable: true,
      },
    };
  }
  if (!data) {
    return {
      ok: false,
      error: {
        code: "FORBIDDEN",
        message: "Platform administrator privileges are required for this action.",
      },
    };
  }
  return { ok: true, user, supabase };
}

export type AdminQueueItem = {
  organization: Database["public"]["Tables"]["organizations"]["Row"];
  latestVerification: Database["public"]["Tables"]["organization_verifications"]["Row"] | null;
  evidenceCount: number;
  boundWalletAddress: string | null;
  onChainSynced: boolean;
};

/**
 * Loads all organizations and their latest verification state for platform review.
 * Relies on RLS (`private.is_platform_admin()`), so non-admins receive nothing.
 */
export const listAdminOrganizations = cache(async () => {
  await requirePlatformAdmin("/admin/organizations");
  const supabase = await createSupabaseServerClient();

  const [orgsRes, verificationsRes, evidenceRes, walletsRes, syncsRes] = await Promise.all([
    supabase
      .from("organizations")
      .select("*")
      .order("created_at", { ascending: false }),
    supabase
      .from("organization_verifications")
      .select("*")
      .order("submitted_at", { ascending: false }),
    supabase
      .from("organization_verification_evidence")
      .select("id, organization_id, verification_id"),
    supabase
      .from("organization_wallets")
      .select("organization_id, wallet_address")
      .eq("cluster", SOLANA_CLUSTER)
      .eq("authority_status", "active"),
    supabase
      .from("organization_onchain_syncs")
      .select("organization_id, program_id")
      .eq("cluster", SOLANA_CLUSTER),
  ]);

  if (orgsRes.error) {
    throw new Error("Could not load organizations for review.");
  }
  if (verificationsRes.error) {
    throw new Error("Could not load organization verification requests.");
  }
  if (evidenceRes.error) {
    throw new Error("Could not load verification evidence counts.");
  }

  const latestByOrg = new Map<
    string,
    Database["public"]["Tables"]["organization_verifications"]["Row"]
  >();
  for (const row of verificationsRes.data ?? []) {
    if (!latestByOrg.has(row.organization_id)) {
      latestByOrg.set(row.organization_id, row);
    }
  }

  const evidenceCountByOrg = new Map<string, number>();
  for (const ev of evidenceRes.data ?? []) {
    evidenceCountByOrg.set(
      ev.organization_id,
      (evidenceCountByOrg.get(ev.organization_id) ?? 0) + 1,
    );
  }

  const boundWalletByOrg = new Map<string, string>();
  for (const wallet of walletsRes.data ?? []) {
    if (!boundWalletByOrg.has(wallet.organization_id)) {
      boundWalletByOrg.set(wallet.organization_id, wallet.wallet_address);
    }
  }

  const currentProgramId = PROGRAM_ID.toBase58();
  const syncedOrgIds = new Set<string>(
    (syncsRes.data ?? [])
      .filter((row) => row.program_id === currentProgramId)
      .map((row) => row.organization_id),
  );

  const items: AdminQueueItem[] = (orgsRes.data ?? []).map((organization) => ({
    organization,
    latestVerification: latestByOrg.get(organization.id) ?? null,
    evidenceCount: evidenceCountByOrg.get(organization.id) ?? 0,
    boundWalletAddress: boundWalletByOrg.get(organization.id) ?? null,
    onChainSynced: syncedOrgIds.has(organization.id),
  }));

  return items;
});

export type EvidenceWithSignedUrl = VerificationEvidenceRow & {
  signedUrl: string | null;
};

/**
 * Loads complete organization review details, verification history, evidence files
 * with short-lived signed URLs, and organization-specific audit entries.
 */
export async function getAdminOrganizationDetail(organizationId: string) {
  const admin = await requirePlatformAdmin(`/admin/organizations/${organizationId}`);
  if (!uuidSchema.safeParse(organizationId).success) {
    notFound();
  }

  const supabase = await createSupabaseServerClient();
  const [orgRes, historyRes, evidenceRes, membersRes, walletsRes, logsRes, selfMemberRes, syncRes, openVerRes] =
    await Promise.all([
      supabase.from("organizations").select("*").eq("id", organizationId).maybeSingle(),
      supabase.rpc("list_organization_verification_history", {
        p_organization_id: organizationId,
      }),
      supabase
        .from("organization_verification_evidence")
        .select("*")
        .eq("organization_id", organizationId)
        .order("created_at", { ascending: false }),
      supabase
        .from("organization_members")
        .select("id, role, status, user_id")
        .eq("organization_id", organizationId),
      supabase
        .from("organization_wallets")
        .select("id, wallet_address, cluster, authority_status, verified_at, activated_at")
        .eq("organization_id", organizationId)
        .order("created_at", { ascending: false }),
      supabase.rpc("admin_list_organization_audit_logs", { p_organization_id: organizationId, p_limit: 200 }),
      supabase
        .from("organization_members")
        .select("id")
        .eq("organization_id", organizationId)
        .eq("user_id", admin.id)
        .eq("status", "active")
        .maybeSingle(),
      supabase
        .from("organization_onchain_syncs")
        .select("program_id, organization_pda, authority_wallet, onchain_verification_status, onchain_is_active, last_tx_signature, reconciled_at")
        .eq("organization_id", organizationId)
        .eq("cluster", SOLANA_CLUSTER)
        .maybeSingle(),
      supabase
        .from("organization_verifications")
        .select("id, submitted_by")
        .eq("organization_id", organizationId)
        .in("status", ["submitted", "under_review"])
        .maybeSingle(),
    ]);

  if (orgRes.error) {
    throw new Error("Could not load organization record.");
  }
  if (!orgRes.data) {
    notFound();
  }
  if (historyRes.error || evidenceRes.error || membersRes.error || walletsRes.error || logsRes.error) {
    throw new Error("Could not load full verification review context.");
  }

  const evidenceWithUrls: EvidenceWithSignedUrl[] = await Promise.all(
    (evidenceRes.data ?? []).map(async (item) => {
      const { data } = await supabase.storage
        .from(EVIDENCE_BUCKET)
        .createSignedUrl(item.storage_path, EVIDENCE_SIGNED_URL_TTL_SECONDS);
      return {
        ...item,
        signedUrl: data?.signedUrl ?? null,
      };
    }),
  );

  const history = historyRes.data ?? [];
  const openRequest =
    history.find(
      (entry) => entry.status === "submitted" || entry.status === "under_review",
    ) ?? null;

  // Filtered in the database (not the newest-N platform-wide rows filtered here).
  const auditLogs = logsRes.data ?? [];

  const hasConflictOfInterest =
    Boolean(selfMemberRes.data) || openVerRes.data?.submitted_by === admin.id;

  return {
    admin,
    organization: orgRes.data,
    history,
    openRequest,
    evidence: evidenceWithUrls,
    members: membersRes.data ?? [],
    wallets: walletsRes.data ?? [],
    auditLogs,
    hasConflictOfInterest,
    onChainSync: syncRes.data ?? null,
  };
}

/**
 * Loads the platform-wide immutable audit log feed.
 */
export async function listAdminAuditLogs(limit = 100): Promise<AdminAuditLogRow[]> {
  await requirePlatformAdmin("/admin/audit-log");
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("admin_list_audit_logs", {
    p_limit: limit,
  });
  if (error) {
    throw new Error("Could not load platform audit log.");
  }
  return data ?? [];
}

/**
 * Loads verification history and evidence (with short-lived signed URLs) for an
 * organization member inside their workspace.
 */
export async function getOrganizationVerificationContext(organizationId: string) {
  const supabase = await createSupabaseServerClient();
  const [historyRes, evidenceRes] = await Promise.all([
    supabase.rpc("list_organization_verification_history", {
      p_organization_id: organizationId,
    }),
    supabase
      .from("organization_verification_evidence")
      .select("*")
      .eq("organization_id", organizationId)
      .order("created_at", { ascending: false }),
  ]);

  if (historyRes.error || evidenceRes.error) {
    throw new Error("Could not load verification status and evidence.");
  }

  const evidenceWithUrls: EvidenceWithSignedUrl[] = await Promise.all(
    (evidenceRes.data ?? []).map(async (item) => {
      const { data } = await supabase.storage
        .from(EVIDENCE_BUCKET)
        .createSignedUrl(item.storage_path, EVIDENCE_SIGNED_URL_TTL_SECONDS);
      return {
        ...item,
        signedUrl: data?.signedUrl ?? null,
      };
    }),
  );

  return {
    history: historyRes.data ?? [],
    evidence: evidenceWithUrls,
  };
}
