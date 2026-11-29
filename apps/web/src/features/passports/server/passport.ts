import "server-only";
import { computeCanonicalBatchCommitment } from "@/features/batches/canonical-hash";
import { fetchOnChainBatch, type OnChainBatch } from "@/lib/solana/program";
import { serverConnection } from "@/lib/solana/server-sync";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { commitmentVerdict, type CommitmentVerdict } from "../verify";

/**
 * Public product passport loader. Runs on the server with the service role, but returns
 * ONLY public-friendly fields of PUBLISHED lots: no evidence files, storage paths,
 * notes, private details, payment or member data. Evidence is represented only by count.
 */
export type PassportNode = {
  id: string;
  name: string;
  reference: string;
  batchKind: string;
  commodityCode: string;
  quantityText: string;
  quantityUnit: string;
  originCountry: string;
  originRegion: string | null;
  productionStart: string | null;
  productionEnd: string | null;
  lifecycleStatus: string;
  organizationName: string;
  custodianName: string | null;
  sources: { name: string; type: string; country: string | null; region: string | null }[];
  evidenceCount: number;
  correctionsCount: number;
  reviewFlags: string[];
  recordHashHex: string;
  storedHashHex: string | null;
  chainTx: string | null;
  chainPda: string | null;
  onchainStatus: string | null;
  verdict: CommitmentVerdict;
  parents: PassportNode[];
  custodyHistory: { from: string; to: string; at: string | null; tx: string | null; sale: boolean }[];
};

async function loadNode(batchId: string, depth: number, seen: Set<string>): Promise<PassportNode | null> {
  if (seen.has(batchId) || depth > 4) return null;
  seen.add(batchId);
  const admin = createSupabaseAdminClient();
  const { data: lot } = await admin
    .from("batches")
    .select("id, organization_id, custodian_organization_id, batch_kind, commodity_code, reference, name, origin_country_code, origin_region, origin_locality, quantity_text:quantity::text, quantity_unit, production_period_start, production_period_end, details, details_schema_version, notes, lifecycle_status, record_hash, chain_batch_pda, chain_tx_signature")
    .eq("id", batchId)
    .maybeSingle();
  if (!lot || lot.lifecycle_status === "draft") return null;

  const [sources, evidence, lineage, corrections, flags, transfers, orgs] = await Promise.all([
    admin.from("batch_source_declarations").select("id, source_type, name, country_code, region, locality, external_reference, notes, created_at").eq("batch_id", batchId),
    admin.from("evidence_documents").select("id, document_type, mime_type, size_bytes, content_sha256, source_declaration_id, created_at").eq("batch_id", batchId),
    admin.from("batch_lineage").select("parent_batch_id, position").eq("child_batch_id", batchId).order("position"),
    admin.from("batch_corrections").select("id", { count: "exact", head: true }).eq("batch_id", batchId),
    admin.from("batch_review_flags").select("reason").eq("batch_id", batchId),
    admin.from("custody_transfers").select("from_organization_id, to_organization_id, resolved_at, resolve_tx, sale_id").eq("batch_id", batchId).eq("status", "accepted").order("resolved_at"),
    admin.from("organizations").select("id, name"),
  ]);
  const orgName = (id: string | null) => orgs.data?.find((o) => o.id === id)?.name ?? "Unknown organization";
  const lineageRows = lineage.data ?? [];
  const parentIds: [string, string] | null =
    lineageRows.length === 2 ? [lineageRows[0].parent_batch_id, lineageRows[1].parent_batch_id] : null;

  const commitment = await computeCanonicalBatchCommitment({
    ...lot,
    sources: sources.data ?? [],
    evidence: evidence.data ?? [],
    parent_batch_ids: parentIds,
  });

  let onchain: OnChainBatch | null | undefined;
  try {
    onchain = await fetchOnChainBatch(serverConnection(), batchId);
  } catch {
    onchain = undefined;
  }

  const parents = parentIds
    ? (await Promise.all(parentIds.map((id) => loadNode(id, depth + 1, seen)))).filter((n): n is PassportNode => n !== null)
    : [];

  const custodianOrg = onchain ? onchain.currentCustodianOrg : (lot.custodian_organization_id ?? lot.organization_id);
  return {
    id: lot.id,
    name: lot.name,
    reference: lot.reference,
    batchKind: lot.batch_kind,
    commodityCode: lot.commodity_code,
    quantityText: lot.quantity_text,
    quantityUnit: lot.quantity_unit,
    originCountry: lot.origin_country_code,
    originRegion: lot.origin_region,
    productionStart: lot.production_period_start,
    productionEnd: lot.production_period_end,
    lifecycleStatus: onchain?.lifecycleStatus ?? lot.lifecycle_status,
    organizationName: orgName(lot.organization_id),
    custodianName: orgName(custodianOrg),
    sources: (sources.data ?? []).map((s) => ({ name: s.name, type: s.source_type, country: s.country_code, region: s.region })),
    evidenceCount: evidence.data?.length ?? 0,
    correctionsCount: corrections.count ?? 0,
    reviewFlags: (flags.data ?? []).map((f) => f.reason),
    recordHashHex: commitment.digestHex,
    storedHashHex: lot.record_hash,
    chainTx: lot.chain_tx_signature,
    chainPda: lot.chain_batch_pda,
    onchainStatus: onchain?.lifecycleStatus ?? null,
    verdict: commitmentVerdict({
      recomputedHashHex: commitment.digestHex,
      storedHashHex: lot.record_hash,
      quantityScaled: commitment.quantityScaled,
      unit: lot.quantity_unit,
      parentBatchIds: parentIds,
      onchain,
    }),
    parents,
    custodyHistory: (transfers.data ?? []).map((t) => ({
      from: orgName(t.from_organization_id),
      to: orgName(t.to_organization_id),
      at: t.resolved_at,
      tx: t.resolve_tx,
      sale: Boolean(t.sale_id),
    })),
  };
}

export async function loadPassport(batchId: string): Promise<PassportNode | null> {
  if (!/^[0-9a-f-]{36}$/i.test(batchId)) return null;
  return loadNode(batchId.toLowerCase(), 0, new Set());
}
