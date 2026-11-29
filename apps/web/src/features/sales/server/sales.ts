import "server-only";
import { z } from "zod";
import { authorizePlatformAdminAction } from "@/features/administration/server/platform-admin";
import { getAuthenticatedUser } from "@/features/auth/server/session";
import { authorizeOrganizationAction } from "@/features/organizations/server/memberships";
import { bytesToHex, canonicalizeJsonValue } from "@/features/batches/canonical-hash";
import { fetchOnChainBatch, fetchOnChainOrganization, fetchOnChainSale } from "@/lib/solana/program";
import { checkProgramTransaction, fail, mirrorBatchState, recordEvent, serverConnection, type SyncResult } from "@/lib/solana/server-sync";
import { isValidEd25519Signature } from "@/lib/solana/wallet-authority";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { solToLamports } from "../amounts";

/** Index of `verified` in the on-chain VerificationStatus enum (see lib/solana/program.ts). */
const ONCHAIN_VERIFIED = 2;

export const SALE_TERMS_SCHEMA = "traceafrica.sale.v1";

export const prepareSaleSchema = z.object({
  organizationId: z.uuid(),
  batchId: z.uuid(),
  buyerOrganizationId: z.uuid(),
  priceSol: z.string().trim().regex(/^\d{1,6}(\.\d{1,9})?$/, "Price in SOL: up to 6 digits and 9 decimals"),
  paymentMethod: z.enum(["sol", "bank"]),
  deliveryTerms: z.string().trim().max(1000).optional(),
});

export const syncSaleSchema = z.object({
  organizationId: z.uuid().optional(),
  saleId: z.uuid(),
  txSignature: z.string().refine(isValidEd25519Signature).optional(),
  action: z.enum(["create", "accept", "pay", "cancel", "attest", "complete"]).optional(),
});


async function sha256Hex(text: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return bytesToHex(new Uint8Array(digest));
}

/**
 * T2.6 step 1: the seller fixes the terms. The server checks role, verification of both
 * parties, and that the lot is available and held by the seller on chain, then stores
 * the immutable terms + SHA-256 that the seller's wallet commits in `create_sale`.
 */
export async function prepareSale(input: z.output<typeof prepareSaleSchema>): Promise<
  SyncResult<{ saleId: string; termsHashHex: string; priceLamports: string }>
> {
  const auth = await authorizeOrganizationAction(input.organizationId, "traceability.draft.create");
  if (!auth.ok) return fail(auth.error.code, auth.error.message, 403);
  if (input.buyerOrganizationId === auth.organizationId) return fail("VALIDATION_ERROR", "Choose a different buyer organization.");

  const admin = createSupabaseAdminClient();
  const [{ data: orgs }, { data: dbBatch }] = await Promise.all([
    admin
      .from("organizations")
      .select("id, name, verification_status, lifecycle_status")
      .in("id", [auth.organizationId, input.buyerOrganizationId]),
    admin
      .from("batches")
      .select("id, organization_id, custodian_organization_id, lifecycle_status")
      .eq("id", input.batchId)
      .maybeSingle(),
  ]);
  const seller = orgs?.find((o) => o.id === auth.organizationId);
  const buyer = orgs?.find((o) => o.id === input.buyerOrganizationId);
  if (seller?.verification_status !== "verified" || buyer?.verification_status !== "verified") {
    return fail("FORBIDDEN", "Both seller and buyer must be platform-verified organizations to trade.", 403);
  }
  if (
    !dbBatch ||
    dbBatch.lifecycle_status !== "available" ||
    (dbBatch.custodian_organization_id ?? dbBatch.organization_id) !== auth.organizationId
  ) {
    return fail("BATCH_NOT_AVAILABLE", "The lot must be published, available and held by your organization.", 409);
  }

  let onchain: Awaited<ReturnType<typeof fetchOnChainBatch>>;
  let sellerOnChain: Awaited<ReturnType<typeof fetchOnChainOrganization>>;
  let buyerOnChain: Awaited<ReturnType<typeof fetchOnChainOrganization>>;
  try {
    const connection = serverConnection();
    [onchain, sellerOnChain, buyerOnChain] = await Promise.all([
      fetchOnChainBatch(connection, input.batchId),
      fetchOnChainOrganization(connection, auth.organizationId),
      fetchOnChainOrganization(connection, input.buyerOrganizationId),
    ]);
  } catch {
    return fail("CHAIN_SYNC_PENDING", "Could not reach Solana Devnet to verify the lot state. Try again.", 503);
  }
  // create_sale requires both organizations to be registered, active and verified ON CHAIN.
  // Check here so the seller is never asked to sign a transaction that must fail.
  for (const [org, chain, who] of [
    [seller, sellerOnChain, "Your organization"],
    [buyer, buyerOnChain, buyer.name],
  ] as const) {
    if (!chain || !chain.isActive) {
      return fail("FORBIDDEN", `${who} has not registered on Solana yet (Organization → Signing wallet → Register on Solana).`, 409);
    }
    if (chain.verificationIndex !== ONCHAIN_VERIFIED) {
      return fail("FORBIDDEN", `${org === seller ? "Your organization" : buyer.name} is verified in TraceAfrica but not yet on Solana. Ask the platform admin to record the verification on chain.`, 409);
    }
  }
  if (!onchain || onchain.lifecycleStatus !== "available" || onchain.isLocked || onchain.currentCustodianOrg !== auth.organizationId) {
    return fail("BATCH_NOT_AVAILABLE", "The lot must be registered, available, unreserved and held by your organization on Solana.", 409);
  }
  const lamports = solToLamports(input.priceSol);
  if (lamports <= BigInt(0)) return fail("VALIDATION_ERROR", "Price must be greater than zero.");

  // Cancel any stale/abandoned 'prepared' sale rows for this batch that were never submitted on-chain.
  await admin
    .from("sales")
    .update({ status: "cancelled" })
    .eq("batch_id", input.batchId)
    .eq("seller_organization_id", auth.organizationId)
    .eq("status", "prepared");

  const saleId = globalThis.crypto.randomUUID();
  const terms = canonicalizeJsonValue({
    schema: SALE_TERMS_SCHEMA,
    sale_id: saleId,
    batch_id: input.batchId,
    batch_record_hash: onchain.recordHashHex,
    seller_organization_id: auth.organizationId,
    buyer_organization_id: input.buyerOrganizationId,
    price_lamports: lamports.toString(),
    currency: "SOL",
    payment_method: input.paymentMethod,
    delivery_terms: input.deliveryTerms || null,
  }) as Record<string, unknown>;
  const termsHashHex = await sha256Hex(JSON.stringify(terms));

  const { error } = await admin.from("sales").insert({
    id: saleId,
    batch_id: input.batchId,
    seller_organization_id: auth.organizationId,
    buyer_organization_id: input.buyerOrganizationId,
    price_lamports: Number(lamports),
    payment_method: input.paymentMethod,
    terms: terms as never,
    terms_hash: termsHashHex,
    status: "prepared",
    created_by: auth.user.id,
  });
  if (error) return fail("INTERNAL_ERROR", error.message, 500);
  return { ok: true, saleId, termsHashHex, priceLamports: lamports.toString() };
}

const TX_COLUMN = {
  create: "create_tx",
  accept: "accept_tx",
  pay: "payment_tx",
  attest: "payment_tx",
  complete: "completion_tx",
  cancel: null,
} as const;

/**
 * Mirrors a SaleAccount into `sales` after verifying the on-chain terms equal the stored
 * immutable terms. Shared by the party route, the admin attestation route and custody
 * completion. Idempotent: a retry after an interrupted update never re-pays.
 */
export async function syncSaleFromChain(
  input: { saleId: string; txSignature?: string; action?: keyof typeof TX_COLUMN },
  actingUserId: string,
): Promise<SyncResult<{ state: string }>> {
  const admin = createSupabaseAdminClient();
  const { data: row } = await admin.from("sales").select("*").eq("id", input.saleId).maybeSingle();
  if (!row) return fail("NOT_FOUND", "Sale not found.", 404);

  const connection = serverConnection();
  let onchain: Awaited<ReturnType<typeof fetchOnChainSale>>;
  try {
    onchain = await fetchOnChainSale(connection, input.saleId);
  } catch {
    return fail("CHAIN_SYNC_PENDING", "Could not reach Solana Devnet right now. Try syncing again.", 503);
  }
  if (!onchain) {
    if ((await checkProgramTransaction(connection, input.txSignature)) === "failed") {
      return fail("VALIDATION_ERROR", "Solana rejected the sale transaction.", 422);
    }
    return fail("CHAIN_SYNC_PENDING", "Sale is not on Solana yet.", 202);
  }
  const termsMatch =
    onchain.termsHashHex === row.terms_hash &&
    onchain.priceLamports === BigInt(row.price_lamports) &&
    onchain.paymentMethod === row.payment_method &&
    onchain.sellerOrg === row.seller_organization_id &&
    onchain.buyerOrg === row.buyer_organization_id &&
    onchain.batchId === row.batch_id;
  if (!termsMatch) return fail("VALIDATION_ERROR", "On-chain sale terms do not match the stored agreement.", 409);

  if (input.txSignature && (await checkProgramTransaction(connection, input.txSignature)) === "failed") {
    return fail("VALIDATION_ERROR", "Solana rejected the transaction; the sale is unchanged.", 422);
  }

  const column = input.action ? TX_COLUMN[input.action] : null;
  const update: Record<string, unknown> = { status: onchain.status };
  if (column && input.txSignature && !row[column]) update[column] = input.txSignature;
  if (onchain.paidBy && !row.paid_by_wallet) {
    update.paid_by_wallet = onchain.paidBy;
    update.paid_at = new Date(onchain.paidAt * 1000).toISOString();
  }
  if (row.status !== onchain.status || Object.keys(update).length > 1) {
    const { error } = await admin.from("sales").update(update as never).eq("id", input.saleId);
    if (error) return fail("INTERNAL_ERROR", error.message, 500);
    if (row.status !== onchain.status) {
      await recordEvent({
        batchId: row.batch_id,
        eventType: `sale_${onchain.status}`,
        actorUserId: actingUserId,
        actorWallet: onchain.paidBy,
        txSignature: input.txSignature,
        dedupeKey: `sale:${input.saleId}:${onchain.status}`,
        payload: { sale_id: input.saleId, price_lamports: row.price_lamports.toString(), method: row.payment_method },
      });
    }
  }
  if (row.payment_method === "bank" && onchain.paidBy && onchain.status !== "cancelled") {
    // The attestation must commit the approved review decision for THIS sale.
    const { data: sub } = await admin.from("bank_payment_submissions").select("*").eq("sale_id", input.saleId).maybeSingle();
    if (!sub || sub.review_status !== "approved" || sub.decision_hash !== onchain.paymentReferenceHex) {
      return fail("VALIDATION_ERROR", "On-chain attestation does not match an approved bank review for this sale.", 409);
    }
    if (!sub.attestation_tx && input.action === "attest" && input.txSignature) {
      await admin.from("bank_payment_submissions").update({ attestation_tx: input.txSignature }).eq("id", sub.id);
      await admin.from("bank_review_events").insert({
        submission_id: sub.id,
        actor_user_id: actingUserId,
        action: "attested_onchain",
        decision_hash: sub.decision_hash,
        tx_signature: input.txSignature,
      });
    }
  }
  await mirrorBatchState(row.batch_id);
  return { ok: true, state: onchain.status };
}

/** Route entry: caller must belong to the seller or buyer, or be a platform admin. */
export async function syncSaleForCaller(input: z.output<typeof syncSaleSchema>): Promise<SyncResult<{ state: string }>> {
  // Authenticate before touching any data so anonymous callers learn nothing about sale ids.
  if (!(await getAuthenticatedUser())) return fail("UNAUTHORIZED", "Sign in to continue.", 401);
  const admin = createSupabaseAdminClient();
  const { data: row } = await admin
    .from("sales")
    .select("seller_organization_id, buyer_organization_id")
    .eq("id", input.saleId)
    .maybeSingle();
  if (!row) return fail("NOT_FOUND", "Sale not found.", 404);

  if (input.organizationId && [row.seller_organization_id, row.buyer_organization_id].includes(input.organizationId)) {
    const auth = await authorizeOrganizationAction(input.organizationId, "organization.read");
    if (!auth.ok) return fail(auth.error.code, auth.error.message, 403);
    return syncSaleFromChain(input, auth.user.id);
  }
  const platform = await authorizePlatformAdminAction();
  if (!platform.ok) return fail("FORBIDDEN", "Not a party to this sale.", 403);
  return syncSaleFromChain(input, platform.user.id);
}

/** Sales where this organization is seller or buyer (RLS-scoped). */
export async function listSales(organizationId: string) {
  const auth = await authorizeOrganizationAction(organizationId, "organization.read");
  if (!auth.ok) return [];
  const { data } = await auth.supabase
    .from("sales")
    .select("*, batch:batches(id, name, reference, quantity_text:quantity::text, quantity_unit), seller:organizations!sales_seller_organization_id_fkey(name), buyer:organizations!sales_buyer_organization_id_fkey(name), bank:bank_payment_submissions(*), transfers:custody_transfers(id, status, created_at)")
    .or(`seller_organization_id.eq.${auth.organizationId},buyer_organization_id.eq.${auth.organizationId}`)
    .order("created_at", { ascending: false })
    .limit(50);
  // An unsigned draft offer ("prepared", never on chain) is only actionable while it is the
  // newest sale for its lot. Older drafts were superseded and would fail if signed: hide them.
  const newestForLot = new Set<string>();
  return (data ?? []).filter((sale) => {
    const isNewest = !newestForLot.has(sale.batch_id);
    newestForLot.add(sale.batch_id);
    return sale.status !== "prepared" || isNewest;
  });
}
