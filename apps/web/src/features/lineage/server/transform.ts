import "server-only";
import { PublicKey } from "@solana/web3.js";
import { z } from "zod";
import { getBatchCommitmentContext } from "@/features/batches/server/batch-registration";
import { runBatchSupplyChainAudit } from "@/features/auditing/server/audits";
import { authorizeOrganizationAction } from "@/features/organizations/server/memberships";
import { PROGRAM_ID, SOLANA_CLUSTER } from "@/lib/solana/config";
import { fetchOnChainBatch, fetchOnChainOrganization } from "@/lib/solana/program";
import { fail, mirrorBatchState, recordEvent, serverConnection, checkProgramTransaction, type SyncResult } from "@/lib/solana/server-sync";
import { isValidEd25519Signature, isValidSolanaAddress } from "@/lib/solana/wallet-authority";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const prepareTransformSchema = z.object({
  organizationId: z.uuid(),
  parentA: z.uuid(),
  parentB: z.uuid(),
  name: z.string().trim().min(2).max(200),
  reference: z.string().trim().max(64).optional(),
  quantity: z.string().trim().regex(/^\d{1,9}(\.\d{1,6})?$/, "Quantity: up to 9 digits and 6 decimals"),
  unit: z.enum(["kg", "g", "t", "lb", "ct"]),
  notes: z.string().trim().max(4000).optional(),
  signerWallet: z.string().refine(isValidSolanaAddress, "Connect a valid Solana wallet."),
}).refine((v) => v.parentA !== v.parentB, { message: "Select two different input lots.", path: ["parentB"] });

export const reconcileTransformSchema = z.object({
  organizationId: z.uuid(),
  batchId: z.uuid(),
  txSignature: z.string().refine(isValidEd25519Signature).optional(),
});

/**
 * T2.3 step 1: verify role + bound wallet + on-chain org, create the draft output with
 * its two lineage rows (DB RPC re-checks both parents are available and held by the
 * organization), and return the canonical commitment the wallet must sign.
 */
export async function prepareTransformation(input: z.output<typeof prepareTransformSchema>): Promise<
  SyncResult<{ batchId: string; recordHashHex: string; quantityScaled: string; unitCode: string; parents: [string, string] }>
> {
  const auth = await authorizeOrganizationAction(input.organizationId, "traceability.draft.create");
  if (!auth.ok) return fail(auth.error.code, auth.error.message, 403);

  const { data: wallet } = await auth.supabase
    .from("organization_wallets")
    .select("wallet_address")
    .eq("organization_id", auth.organizationId)
    .eq("cluster", SOLANA_CLUSTER)
    .eq("authority_status", "active")
    .maybeSingle();
  if (!wallet || wallet.wallet_address !== input.signerWallet) {
    return fail("UNAUTHORIZED_WALLET", "Connect this organization's bound signing wallet.", 403);
  }
  const connection = serverConnection();
  let org: Awaited<ReturnType<typeof fetchOnChainOrganization>>;
  let a: Awaited<ReturnType<typeof fetchOnChainBatch>>;
  let b: Awaited<ReturnType<typeof fetchOnChainBatch>>;
  try {
    [org, a, b] = await Promise.all([
      fetchOnChainOrganization(connection, auth.organizationId),
      fetchOnChainBatch(connection, input.parentA),
      fetchOnChainBatch(connection, input.parentB),
    ]);
  } catch {
    return fail("CHAIN_SYNC_PENDING", "Could not reach Solana Devnet to verify the input lots. Try again.", 503);
  }
  if (!org || !org.isActive || org.authority !== input.signerWallet) {
    return fail("UNAUTHORIZED_WALLET", "The organization is not registered on Solana with this wallet.", 403);
  }
  for (const parent of [a, b]) {
    if (!parent || parent.lifecycleStatus !== "available" || parent.isLocked || parent.currentCustodianOrg !== auth.organizationId) {
      return fail("BATCH_NOT_AVAILABLE", "Both inputs must be registered, available, unreserved and held by this organization on Solana.", 409);
    }
  }

  const { data: batchId, error } = await createSupabaseAdminClient().rpc("create_transformation_draft", {
    p_organization_id: auth.organizationId,
    p_acting_user_id: auth.user.id,
    p_parent_a: input.parentA,
    p_parent_b: input.parentB,
    p_name: input.name,
    p_reference: input.reference ?? "",
    p_quantity: Number(input.quantity),
    p_quantity_unit: input.unit,
    p_notes: input.notes ?? "",
  });
  if (error || !batchId) {
    return fail("VALIDATION_ERROR", error?.message ?? "Could not create the transformation draft.", 409);
  }

  const ctx = await getBatchCommitmentContext(auth.organizationId, batchId);
  if (!ctx || !ctx.parentBatchIds) return fail("INTERNAL_ERROR", "Draft output could not be reloaded.", 500);
  return {
    ok: true,
    batchId,
    recordHashHex: ctx.commitment.digestHex,
    quantityScaled: ctx.commitment.quantityScaled.toString(),
    unitCode: ctx.lot.quantity_unit,
    parents: ctx.parentBatchIds,
  };
}

/**
 * T2.3 step 2 (also the retry/recovery path): read the output BatchAccount from Devnet,
 * verify quantity/unit/hash and BOTH parents against the canonical draft, then finalize
 * the output and mirror both parents as consumed. Idempotent.
 */
export async function reconcileTransformation(input: z.output<typeof reconcileTransformSchema>): Promise<
  SyncResult<{ state: "confirmed"; txSignature: string | null }>
> {
  const auth = await authorizeOrganizationAction(input.organizationId, "traceability.draft.edit");
  if (!auth.ok) return fail(auth.error.code, auth.error.message, 403);

  const ctx = await getBatchCommitmentContext(auth.organizationId, input.batchId);
  if (!ctx || !ctx.parentBatchIds) return fail("NOT_FOUND", "Transformation output not found.", 404);

  const connection = serverConnection();
  let onchain: Awaited<ReturnType<typeof fetchOnChainBatch>>;
  try {
    onchain = await fetchOnChainBatch(connection, input.batchId);
  } catch {
    return fail("CHAIN_SYNC_PENDING", "Could not reach Solana Devnet right now. Sync again before re-sending.", 503);
  }
  if (!onchain) {
    const txState = await checkProgramTransaction(connection, input.txSignature);
    if (txState === "failed") {
      return fail("BATCH_NOT_AVAILABLE", "Solana rejected the transformation. Inputs were not consumed; the output stays a draft.", 422);
    }
    return fail("CHAIN_SYNC_PENDING", "Output not visible on Solana Devnet yet. Sync again before re-sending.", 202);
  }

  const [pa, pb] = ctx.parentBatchIds;
  const matches =
    onchain.originatingOrg === auth.organizationId &&
    onchain.quantityScaled === ctx.commitment.quantityScaled &&
    onchain.unit === ctx.lot.quantity_unit &&
    onchain.recordHashHex === ctx.commitment.digestHex &&
    onchain.parentBatchIds?.[0] === pa &&
    onchain.parentBatchIds?.[1] === pb;
  if (!matches) {
    return fail("VALIDATION_ERROR", "On-chain output does not match the canonical draft (hash, quantity or parents).", 409);
  }

  let signature = input.txSignature ?? ctx.lot.chain_tx_signature ?? null;
  if (!signature) {
    const [latest] = await connection.getSignaturesForAddress(new PublicKey(onchain.address), { limit: 1 });
    signature = latest?.signature ?? null;
  }
  if (!signature) return fail("CHAIN_SYNC_PENDING", "Waiting for the transaction signature to be indexed.", 202);

  const admin = createSupabaseAdminClient();
  if (ctx.lot.lifecycle_status === "draft") {
    const { error } = await admin.rpc("finalize_batch_from_chain", {
      p_operation_id: null as unknown as string,
      p_organization_id: auth.organizationId,
      p_batch_id: input.batchId,
      p_acting_user_id: auth.user.id,
      p_cluster: SOLANA_CLUSTER,
      p_program_id: PROGRAM_ID.toBase58(),
      p_batch_pda: onchain.address,
      p_signer_wallet: onchain.currentCustodian,
      p_record_hash: ctx.commitment.digestHex,
      p_tx_signature: signature,
      p_registered_at: new Date(onchain.registeredAt * 1000).toISOString(),
    });
    if (error) return fail("INTERNAL_ERROR", `Could not finalize output: ${error.message}`, 500);
  }

  for (const parent of [pa, pb]) {
    await mirrorBatchState(parent);
    await recordEvent({
      batchId: parent,
      eventType: "batch_consumed_onchain",
      actorUserId: auth.user.id,
      actorWallet: onchain.currentCustodian,
      txSignature: signature,
      payload: { consumed_into: input.batchId },
    });
  }
  await recordEvent({
    batchId: input.batchId,
    eventType: "batch_transformed_onchain",
    actorUserId: auth.user.id,
    actorWallet: onchain.currentCustodian,
    txSignature: signature,
    payload: { parent_batch_ids: [pa, pb] },
  });
  await runBatchSupplyChainAudit(
    { organizationId: auth.organizationId, batchId: input.batchId, triggerMode: "automatic" },
    auth.user.id,
  ).catch(() => undefined);
  return { ok: true, state: "confirmed", txSignature: signature };
}

/** Re-fetches the commitment of an existing draft output so a failed/declined signature can be retried. */
export async function resumeTransformation(organizationId: string, batchId: string): Promise<
  SyncResult<{ batchId: string; recordHashHex: string; quantityScaled: string; unitCode: string; parents: [string, string] }>
> {
  const auth = await authorizeOrganizationAction(organizationId, "traceability.draft.edit");
  if (!auth.ok) return fail(auth.error.code, auth.error.message, 403);
  const ctx = await getBatchCommitmentContext(auth.organizationId, batchId);
  if (!ctx || !ctx.parentBatchIds || ctx.lot.lifecycle_status !== "draft") {
    return fail("NOT_FOUND", "No draft transformation output to resume.", 404);
  }
  return {
    ok: true,
    batchId,
    recordHashHex: ctx.commitment.digestHex,
    quantityScaled: ctx.commitment.quantityScaled.toString(),
    unitCode: ctx.lot.quantity_unit,
    parents: ctx.parentBatchIds,
  };
}

/** Lots this organization can use as transformation inputs (available, held, published). */
/** Sale states in which the lot is reserved on chain for the buyer. */
export const OPEN_SALE_STATUSES = ["proposed", "accepted", "paid"] as const;

export async function listHeldLots(organizationId: string) {
  const auth = await authorizeOrganizationAction(organizationId, "organization.read");
  if (!auth.ok) return { lots: [], drafts: [] };
  const fields = "id, organization_id, custodian_organization_id, batch_kind, name, reference, commodity_code, quantity_text:quantity::text, quantity_unit, lifecycle_status, record_hash, chain_tx_signature, created_at";
  const [held, drafts] = await Promise.all([
    auth.supabase
      .from("batches")
      .select(fields)
      .neq("lifecycle_status", "draft")
      .or(`custodian_organization_id.eq.${auth.organizationId},and(custodian_organization_id.is.null,organization_id.eq.${auth.organizationId})`)
      .order("created_at", { ascending: false }),
    auth.supabase
      .from("batches")
      .select(fields)
      .eq("organization_id", auth.organizationId)
      .eq("lifecycle_status", "draft")
      .eq("batch_kind", "transformed" as never)
      .order("created_at", { ascending: false }),
  ]);
  const heldLots = held.data ?? [];
  // A lot reserved by an open sale is "available" in the database but locked on chain:
  // only the sale's own shipment can move it. Mark it so no page offers it for anything else.
  const reservations = new Map<string, { saleId: string; buyerName: string }>();
  if (heldLots.length > 0) {
    const { data: openSales } = await auth.supabase
      .from("sales")
      .select("id, batch_id, buyer:organizations!sales_buyer_organization_id_fkey(name)")
      .in("batch_id", heldLots.map((l) => l.id))
      .eq("seller_organization_id", auth.organizationId)
      .in("status", [...OPEN_SALE_STATUSES]);
    for (const s of openSales ?? []) {
      const buyer = s.buyer as unknown as { name: string } | null;
      reservations.set(s.batch_id, { saleId: s.id, buyerName: buyer?.name ?? "buyer" });
    }
  }
  return {
    lots: heldLots.map((l) => ({ ...l, reserved_by_sale: reservations.get(l.id) ?? null })),
    drafts: drafts.data ?? [],
  };
}
