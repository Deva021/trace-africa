import "server-only";
import { z } from "zod";
import { syncSaleFromChain } from "@/features/sales/server/sales";
import { authorizeOrganizationAction } from "@/features/organizations/server/memberships";
import { PROGRAM_ID } from "@/lib/solana/config";
import { salePda } from "@/lib/solana/pda";
import { fetchOnChainBatch, fetchOnChainTransfer } from "@/lib/solana/program";
import { checkProgramTransaction, fail, holderOf, mirrorBatchState, recordEvent, serverConnection, type SyncResult } from "@/lib/solana/server-sync";
import { isValidEd25519Signature } from "@/lib/solana/wallet-authority";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const syncCustodySchema = z.object({
  organizationId: z.uuid(),
  batchId: z.uuid(),
  txSignature: z.string().refine(isValidEd25519Signature).optional(),
});

/** Active organizations other parties can transfer to / sell to (name + status only). */
export async function listCounterpartyOrganizations(excludeOrganizationId: string) {
  const { data } = await createSupabaseAdminClient()
    .from("organizations")
    .select("id, name, verification_status")
    .eq("lifecycle_status", "active")
    .neq("id", excludeOrganizationId)
    .order("name");
  return data ?? [];
}

/**
 * T2.5 / T3.4: mirrors the on-chain CustodyTransfer + BatchAccount into
 * `custody_transfers` / `batches`. Called after initiate, accept, reject or cancel, and
 * any time later as a recovery path. Custody in Supabase only ever follows the chain.
 */
export async function syncCustodyFromChain(input: z.output<typeof syncCustodySchema>): Promise<
  SyncResult<{ state: "pending" | "accepted" | "cancelled" | "idle" }>
> {
  const auth = await authorizeOrganizationAction(input.organizationId, "organization.read");
  if (!auth.ok) return fail(auth.error.code, auth.error.message, 403);

  const admin = createSupabaseAdminClient();
  const connection = serverConnection();
  let transfer: Awaited<ReturnType<typeof fetchOnChainTransfer>>;
  let onchainBatch: Awaited<ReturnType<typeof fetchOnChainBatch>>;
  try {
    [transfer, onchainBatch] = await Promise.all([
      fetchOnChainTransfer(connection, input.batchId),
      fetchOnChainBatch(connection, input.batchId),
    ]);
  } catch {
    return fail("CHAIN_SYNC_PENDING", "Could not reach Solana Devnet right now. Try syncing again.", 503);
  }
  const [rowRes, pendingRes] = await Promise.all([
    admin.from("batches").select("id, organization_id, custodian_organization_id").eq("id", input.batchId).maybeSingle(),
    admin.from("custody_transfers").select("*").eq("batch_id", input.batchId).eq("status", "pending").maybeSingle(),
  ]);
  if (!onchainBatch || !rowRes.data) return fail("NOT_FOUND", "Lot is not registered on Solana.", 404);
  const pending = pendingRes.data;

  const parties = new Set([holderOf(rowRes.data), onchainBatch.currentCustodianOrg]);
  if (transfer) parties.add(transfer.fromOrg).add(transfer.toOrg);
  if (pending) parties.add(pending.from_organization_id).add(pending.to_organization_id);
  if (!parties.has(auth.organizationId)) return fail("FORBIDDEN", "Your organization is not a party to this lot's custody.", 403);

  if (input.txSignature && (await checkProgramTransaction(connection, input.txSignature)) === "failed") {
    await mirrorBatchState(input.batchId, onchainBatch);
    return fail("VALIDATION_ERROR", "Solana rejected the transaction. Custody is unchanged.", 422);
  }

  if (transfer) {
    if (!pending) {
      let saleId: string | null = null;
      if (transfer.sale) {
        const { data: sales } = await admin.from("sales").select("id").eq("batch_id", input.batchId);
        saleId = sales?.find((s) => salePda(s.id, PROGRAM_ID).toBase58() === transfer.sale)?.id ?? null;
      }
      const { error } = await admin.from("custody_transfers").insert({
        batch_id: input.batchId,
        from_organization_id: transfer.fromOrg,
        to_organization_id: transfer.toOrg,
        sale_id: saleId,
        status: "pending",
        initiate_tx: input.txSignature ?? null,
        initiated_by: auth.user.id,
      });
      if (error && error.code !== "23505") return fail("INTERNAL_ERROR", error.message, 500);
      await recordEvent({
        batchId: input.batchId,
        eventType: "custody_transfer_initiated",
        actorUserId: auth.user.id,
        actorWallet: transfer.fromAuthority,
        txSignature: input.txSignature,
        dedupeKey: `transfer:init:${input.batchId}:${transfer.createdAt}`,
        payload: { from: transfer.fromOrg, to: transfer.toOrg, sale: transfer.sale },
      });
    }
    await mirrorBatchState(input.batchId, onchainBatch);
    return { ok: true, state: "pending" };
  }

  if (pending) {
    const accepted = onchainBatch.currentCustodianOrg === pending.to_organization_id;
    await admin
      .from("custody_transfers")
      .update({
        status: accepted ? "accepted" : "cancelled",
        resolve_tx: input.txSignature ?? null,
        resolved_at: new Date().toISOString(),
      })
      .eq("id", pending.id)
      .eq("status", "pending");
    await mirrorBatchState(input.batchId, onchainBatch);
    await recordEvent({
      batchId: input.batchId,
      eventType: accepted ? "custody_transfer_accepted" : "custody_transfer_cancelled",
      actorUserId: auth.user.id,
      actorWallet: accepted ? onchainBatch.currentCustodian : null,
      txSignature: input.txSignature,
      dedupeKey: `transfer:resolve:${pending.id}:${accepted ? "accepted" : "cancelled"}`,
      payload: { from: pending.from_organization_id, to: pending.to_organization_id, sale_id: pending.sale_id },
    });
    if (pending.sale_id) {
      await syncSaleFromChain({ saleId: pending.sale_id, txSignature: input.txSignature, action: "complete" }, auth.user.id);
    }
    return { ok: true, state: accepted ? "accepted" : "cancelled" };
  }

  await mirrorBatchState(input.batchId, onchainBatch);
  return { ok: true, state: "idle" };
}

/** Transfers where this organization is sender or receiver (RLS-scoped). */
export async function listTransfers(organizationId: string) {
  const auth = await authorizeOrganizationAction(organizationId, "organization.read");
  if (!auth.ok) return [];
  const { data } = await auth.supabase
    .from("custody_transfers")
    .select("*, batch:batches(id, name, reference, quantity_text:quantity::text, quantity_unit, lifecycle_status), from_org:organizations!custody_transfers_from_organization_id_fkey(name), to_org:organizations!custody_transfers_to_organization_id_fkey(name)")
    .or(`from_organization_id.eq.${auth.organizationId},to_organization_id.eq.${auth.organizationId}`)
    .order("created_at", { ascending: false })
    .limit(50);
  return data ?? [];
}
