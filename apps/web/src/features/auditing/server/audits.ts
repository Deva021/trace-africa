import "server-only";
import { z } from "zod";
import { computeCanonicalBatchCommitment } from "@/features/batches/canonical-hash";
import { authorizeOrganizationAction } from "@/features/organizations/server/memberships";
import { fetchOnChainBatch, type OnChainBatch } from "@/lib/solana/program";
import { fail, serverConnection, type SyncResult } from "@/lib/solana/server-sync";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  evaluateSupplyChainAudit,
  type AuditFinding,
  type AuditParentSnapshot,
  type AuditVerdict,
} from "../evaluator";

const MANUAL_AUDIT_COOLDOWN_MS = 60_000;

export const runAuditSchema = z.object({
  organizationId: z.uuid(),
  batchId: z.uuid(),
  triggerMode: z.enum(["automatic", "manual"]).default("manual"),
});

export interface SupplyChainAuditRecord {
  id: string;
  batchId: string;
  batchName: string;
  batchReference: string;
  batchKind: string;
  commodityCode: string;
  quantityText: string;
  quantityUnit: string;
  lifecycleStatus: string;
  triggerMode: "automatic" | "manual";
  verdict: AuditVerdict;
  score: number;
  summary: string;
  onchainVerified: boolean;
  recordHash: string | null;
  findings: AuditFinding[];
  createdAt: string;
}

/**
 * Loads a published lot and its lineage/evidence metadata, runs the deterministic
 * supply-chain audit evaluator against live Solana Devnet state, and persists an
 * append-only audit report if the table is available in Supabase.
 */
export async function runBatchSupplyChainAudit(
  input: z.output<typeof runAuditSchema>,
  actingUserId?: string,
): Promise<SyncResult<{ audit: SupplyChainAuditRecord }>> {
  let userId = actingUserId;
  if (!userId) {
    const auth = await authorizeOrganizationAction(input.organizationId, "organization.read");
    if (!auth.ok) return fail(auth.error.code, auth.error.message, 403);
    userId = auth.user.id;
  }

  const admin = createSupabaseAdminClient();
  const { data: lot } = await admin
    .from("batches")
    .select(
      "id, organization_id, custodian_organization_id, batch_kind, commodity_code, reference, name, origin_country_code, origin_region, origin_locality, quantity_text:quantity::text, quantity_unit, production_period_start, production_period_end, details, details_schema_version, notes, lifecycle_status, record_hash",
    )
    .eq("id", input.batchId)
    .maybeSingle();

  if (!lot) return fail("NOT_FOUND", "Lot not found.", 404);
  if (
    lot.organization_id !== input.organizationId &&
    lot.custodian_organization_id !== input.organizationId
  ) {
    return fail("FORBIDDEN", "Your organization does not own or hold custody of this lot.", 403);
  }
  if (lot.lifecycle_status === "draft") {
    return fail("BATCH_NOT_AVAILABLE", "Finalize and publish the lot before running a supply-chain audit.", 409);
  }

  const [sources, evidence, lineage, corrections, flags] = await Promise.all([
    admin
      .from("batch_source_declarations")
      .select("id, source_type, name, country_code, region, locality, external_reference, notes, created_at")
      .eq("batch_id", input.batchId)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true }),
    admin
      .from("evidence_documents")
      .select("id, document_type, mime_type, size_bytes, content_sha256, source_declaration_id, created_at")
      .eq("batch_id", input.batchId)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true }),
    admin
      .from("batch_lineage")
      .select("parent_batch_id, position")
      .eq("child_batch_id", input.batchId)
      .order("position", { ascending: true }),
    admin.from("batch_corrections").select("id", { count: "exact", head: true }).eq("batch_id", input.batchId),
    admin.from("batch_review_flags").select("reason").eq("batch_id", input.batchId),
  ]);

  const lineageRows = lineage.data ?? [];
  const parentIds: [string, string] | null =
    lineageRows.length === 2 ? [lineageRows[0].parent_batch_id, lineageRows[1].parent_batch_id] : null;

  let parents: [AuditParentSnapshot, AuditParentSnapshot] | null = null;
  if (parentIds) {
    const { data: parentRows } = await admin
      .from("batches")
      .select("id, reference, name, commodity_code, quantity_text:quantity::text, quantity_unit, lifecycle_status")
      .in("id", parentIds);
    const pA = parentRows?.find((p) => p.id === parentIds[0]);
    const pB = parentRows?.find((p) => p.id === parentIds[1]);
    if (pA && pB) {
      parents = [
        {
          id: pA.id,
          reference: pA.reference,
          name: pA.name,
          commodityCode: pA.commodity_code,
          quantityText: pA.quantity_text,
          quantityUnit: pA.quantity_unit,
          lifecycleStatus: pA.lifecycle_status,
        },
        {
          id: pB.id,
          reference: pB.reference,
          name: pB.name,
          commodityCode: pB.commodity_code,
          quantityText: pB.quantity_text,
          quantityUnit: pB.quantity_unit,
          lifecycleStatus: pB.lifecycle_status,
        },
      ];
    }
  }

  const commitment = await computeCanonicalBatchCommitment({
    id: lot.id,
    organization_id: lot.organization_id,
    batch_kind: lot.batch_kind,
    commodity_code: lot.commodity_code,
    reference: lot.reference,
    name: lot.name,
    origin_country_code: lot.origin_country_code,
    origin_region: lot.origin_region,
    origin_locality: lot.origin_locality,
    quantity_text: lot.quantity_text,
    quantity_unit: lot.quantity_unit,
    production_period_start: lot.production_period_start,
    production_period_end: lot.production_period_end,
    details_schema_version: lot.details_schema_version,
    details: lot.details,
    notes: lot.notes,
    sources: sources.data ?? [],
    evidence: evidence.data ?? [],
    parent_batch_ids: parentIds,
  });

  let onchain: OnChainBatch | null | undefined;
  try {
    onchain = await fetchOnChainBatch(serverConnection(), input.batchId);
  } catch {
    onchain = undefined;
  }

  const evaluation = evaluateSupplyChainAudit({
    id: lot.id,
    reference: lot.reference,
    name: lot.name,
    batchKind: lot.batch_kind,
    commodityCode: lot.commodity_code,
    originCountryCode: lot.origin_country_code,
    quantityText: lot.quantity_text,
    quantityUnit: lot.quantity_unit,
    productionPeriodStart: lot.production_period_start,
    productionPeriodEnd: lot.production_period_end,
    lifecycleStatus: lot.lifecycle_status,
    storedHashHex: lot.record_hash,
    recomputedHashHex: commitment.digestHex,
    sourcesCount: sources.data?.length ?? 0,
    evidenceCount: evidence.data?.length ?? 0,
    correctionsCount: corrections.count ?? 0,
    reviewFlags: (flags.data ?? []).map((f) => f.reason),
    parents,
    onchain,
  });

  if (input.triggerMode === "manual") {
    // Audit rows are append-only, so cap manual runs: one per lot per organization per minute.
    const since = new Date(Date.now() - MANUAL_AUDIT_COOLDOWN_MS).toISOString();
    const { data: recent } = await admin
      .from("supply_chain_audits")
      .select("id")
      .eq("batch_id", lot.id)
      .eq("organization_id", input.organizationId)
      .eq("trigger_mode", "manual")
      .gte("created_at", since)
      .limit(1);
    if (recent && recent.length > 0) {
      return fail("RATE_LIMITED", "This lot was audited less than a minute ago. Wait a moment and re-run.", 429);
    }
  }

  let persistedId: string = globalThis.crypto.randomUUID();
  let createdAt = new Date().toISOString();

  // Best-effort persistence into supply_chain_audits (idempotent for automatic runs).
  try {
    if (input.triggerMode === "automatic") {
      const { data: existing } = await admin
        .from("supply_chain_audits")
        .select("id, created_at")
        .eq("batch_id", lot.id)
        .eq("trigger_mode", "automatic")
        .limit(1);
      if (existing && existing.length > 0) {
        persistedId = existing[0].id;
        createdAt = existing[0].created_at;
        return {
          ok: true,
          audit: {
            id: persistedId,
            batchId: lot.id,
            batchName: lot.name,
            batchReference: lot.reference,
            batchKind: lot.batch_kind,
            commodityCode: lot.commodity_code,
            quantityText: lot.quantity_text,
            quantityUnit: lot.quantity_unit,
            lifecycleStatus: lot.lifecycle_status,
            triggerMode: input.triggerMode,
            verdict: evaluation.verdict,
            score: evaluation.score,
            summary: evaluation.summary,
            onchainVerified: evaluation.onchainVerified,
            recordHash: commitment.digestHex,
            findings: evaluation.findings,
            createdAt,
          },
        };
      }
    }

    const { data: inserted, error: insertError } = await admin
      .from("supply_chain_audits")
      .insert({
        organization_id: input.organizationId,
        batch_id: lot.id,
        trigger_mode: input.triggerMode,
        verdict: evaluation.verdict,
        score: evaluation.score,
        summary: evaluation.summary,
        findings: evaluation.findings as never,
        record_hash: commitment.digestHex,
        onchain_verified: evaluation.onchainVerified,
        requested_by: userId,
      })
      .select("id, created_at")
      .maybeSingle();

    if (insertError) {
      console.error("[audits] could not persist audit report", insertError.message);
    } else if (inserted) {
      persistedId = inserted.id;
      createdAt = inserted.created_at;
    }
  } catch {
    // Gracefully fall back to live computed result if migration has not been applied to remote DB yet.
  }

  return {
    ok: true,
    audit: {
      id: persistedId,
      batchId: lot.id,
      batchName: lot.name,
      batchReference: lot.reference,
      batchKind: lot.batch_kind,
      commodityCode: lot.commodity_code,
      quantityText: lot.quantity_text,
      quantityUnit: lot.quantity_unit,
      lifecycleStatus: lot.lifecycle_status,
      triggerMode: input.triggerMode,
      verdict: evaluation.verdict,
      score: evaluation.score,
      summary: evaluation.summary,
      onchainVerified: evaluation.onchainVerified,
      recordHash: commitment.digestHex,
      findings: evaluation.findings,
      createdAt,
    },
  };
}

/**
 * Lists published lots held or originated by the organization along with their latest
 * supply-chain audit evaluation.
 */
export async function listOrganizationAudits(organizationId: string) {
  const auth = await authorizeOrganizationAction(organizationId, "organization.read");
  if (!auth.ok) return { lots: [], history: [] as SupplyChainAuditRecord[] };

  const { data: lots } = await auth.supabase
    .from("batches")
    .select(
      "id, organization_id, custodian_organization_id, batch_kind, name, reference, commodity_code, quantity_text:quantity::text, quantity_unit, lifecycle_status, record_hash, created_at",
    )
    .neq("lifecycle_status", "draft")
    .or(
      `custodian_organization_id.eq.${auth.organizationId},and(custodian_organization_id.is.null,organization_id.eq.${auth.organizationId})`,
    )
    .order("created_at", { ascending: false })
    .limit(50);

  const publishedLots = lots ?? [];
  const history: SupplyChainAuditRecord[] = [];

  try {
    const { data: rows } = await auth.supabase
      .from("supply_chain_audits")
      .select("*, batch:batches(id, name, reference, batch_kind, commodity_code, quantity_text:quantity::text, quantity_unit, lifecycle_status)")
      .eq("organization_id", auth.organizationId)
      .order("created_at", { ascending: false })
      .limit(30);

    for (const r of rows ?? []) {
      const b = r.batch as unknown as {
        id: string;
        name: string;
        reference: string;
        batch_kind: string;
        commodity_code: string;
        quantity_text: string;
        quantity_unit: string;
        lifecycle_status: string;
      } | null;
      if (!b) continue;
      history.push({
        id: r.id,
        batchId: r.batch_id,
        batchName: b.name,
        batchReference: b.reference,
        batchKind: b.batch_kind,
        commodityCode: b.commodity_code,
        quantityText: b.quantity_text,
        quantityUnit: b.quantity_unit,
        lifecycleStatus: b.lifecycle_status,
        triggerMode: (r.trigger_mode === "automatic" ? "automatic" : "manual"),
        verdict: (r.verdict === "pass" || r.verdict === "warn" ? r.verdict : "fail"),
        score: r.score,
        summary: r.summary,
        onchainVerified: r.onchain_verified,
        recordHash: r.record_hash,
        findings: Array.isArray(r.findings) ? (r.findings as unknown as AuditFinding[]) : [],
        createdAt: r.created_at,
      });
    }
  } catch {
    // Table may not exist yet on remote hosted DB before migration push.
  }

  return { lots: publishedLots, history };
}
