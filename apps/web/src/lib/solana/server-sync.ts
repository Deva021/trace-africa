import "server-only";
import { Connection } from "@solana/web3.js";
import { PROGRAM_ID, solanaRpcUrl } from "./config";
import { fetchOnChainBatch, type OnChainBatch } from "./program";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { AppErrorCode } from "@/lib/types/domain";

/**
 * Server-side mirroring of authoritative Solana state into Supabase (T2.3 – T3.4).
 * Every write here happens only AFTER re-reading the on-chain account; nothing the
 * browser claims (status, signature success) is trusted on its own. All functions are
 * idempotent, so an interrupted database update is repaired by simply syncing again.
 */

export type SyncFailure = { ok: false; code: AppErrorCode; message: string; status: number };
export type SyncResult<T> = ({ ok: true } & T) | SyncFailure;

export function fail(code: AppErrorCode, message: string, status = 400): SyncFailure {
  return { ok: false, code, message, status };
}

export function serverConnection(): Connection {
  return new Connection(solanaRpcUrl(), "confirmed");
}

/**
 * Confirms that a signature is a successful transaction that invoked this program.
 * Returns "failed" when the chain recorded an error, "unknown" when not yet visible.
 */
export async function checkProgramTransaction(
  connection: Connection,
  signature: string | undefined,
): Promise<"succeeded" | "failed" | "unknown"> {
  if (!signature) return "unknown";
  const tx = await connection.getTransaction(signature, { commitment: "confirmed", maxSupportedTransactionVersion: 0 });
  if (!tx) return "unknown";
  if (tx.meta?.err) return "failed";
  const keys = tx.transaction.message.getAccountKeys().staticAccountKeys;
  return keys.some((k) => k.equals(PROGRAM_ID)) ? "succeeded" : "failed";
}

type BatchStatus = "draft" | "available" | "transfer_pending" | "consumed";

/**
 * Mirrors lifecycle and current custodian of a published lot from its BatchAccount.
 * Never touches content or commitment columns (those are immutable after T2.2).
 */
export async function mirrorBatchState(batchId: string, onchain?: OnChainBatch | null) {
  const chain = onchain === undefined ? await fetchOnChainBatch(serverConnection(), batchId) : onchain;
  if (!chain) return null;
  const admin = createSupabaseAdminClient();
  const { data: row } = await admin
    .from("batches")
    .select("id, organization_id, lifecycle_status, custodian_organization_id")
    .eq("id", batchId)
    .maybeSingle();
  if (!row || row.lifecycle_status === "draft") return chain;
  const custodian = chain.currentCustodianOrg === row.organization_id ? null : chain.currentCustodianOrg;
  if (row.lifecycle_status !== chain.lifecycleStatus || row.custodian_organization_id !== custodian) {
    const { error } = await admin
      .from("batches")
      .update({
        lifecycle_status: chain.lifecycleStatus as BatchStatus,
        custodian_organization_id: custodian,
        chain_synced_at: new Date().toISOString(),
      })
      .eq("id", batchId);
    if (error) throw new Error(`Could not mirror batch state: ${error.message}`);
  }
  return chain;
}

export async function recordEvent(input: {
  batchId: string;
  eventType: string;
  actorUserId: string;
  actorWallet?: string | null;
  txSignature?: string | null;
  dedupeKey?: string | null;
  payload?: Record<string, unknown>;
}) {
  const admin = createSupabaseAdminClient();
  const { data: batch } = await admin
    .from("batches")
    .select("organization_id, record_hash")
    .eq("id", input.batchId)
    .maybeSingle();
  if (!batch) return;
  if (input.txSignature) {
    // Idempotent: one event per (batch, type, signature).
    const { data: existing } = await admin
      .from("traceability_events")
      .select("id")
      .eq("batch_id", input.batchId)
      .eq("event_type", input.eventType)
      .eq("tx_signature", input.txSignature)
      .limit(1);
    if (existing && existing.length > 0) return;
  } else {
    // Idempotent fallback when no txSignature is passed: deduplicate on dedupeKey or recent identical state transition.
    const { data: recent } = await admin
      .from("traceability_events")
      .select("id, payload")
      .eq("batch_id", input.batchId)
      .eq("event_type", input.eventType)
      .order("created_at", { ascending: false })
      .limit(5);
    if (recent && recent.length > 0) {
      const targetKey = input.dedupeKey ?? JSON.stringify(input.payload ?? {});
      const matched = recent.some((r) => {
        const p = (r.payload ?? {}) as Record<string, unknown>;
        return (input.dedupeKey && p._dedupe_key === input.dedupeKey) || JSON.stringify(p) === targetKey;
      });
      if (matched) return;
    }
  }
  const payloadObj = {
    ...(input.payload ?? {}),
    ...(input.dedupeKey ? { _dedupe_key: input.dedupeKey } : {}),
  };
  await admin.from("traceability_events").insert({
    organization_id: batch.organization_id,
    batch_id: input.batchId,
    event_type: input.eventType,
    actor_user_id: input.actorUserId,
    actor_wallet: input.actorWallet ?? null,
    record_hash: batch.record_hash,
    tx_signature: input.txSignature ?? null,
    payload: payloadObj as never,
  });
}

/** Organization currently holding a lot (custodian, or originator when never transferred). */
export function holderOf(row: { organization_id: string; custodian_organization_id: string | null }): string {
  return row.custodian_organization_id ?? row.organization_id;
}
