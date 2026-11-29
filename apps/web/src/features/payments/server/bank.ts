import "server-only";
import { canonicalizeJsonValue, bytesToHex } from "@/features/batches/canonical-hash";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const SALE_RECEIPTS_BUCKET = "sale-payment-evidence";
export const RECEIPT_MIME_TYPES = ["application/pdf", "image/png", "image/jpeg"] as const;
export const RECEIPT_MAX_BYTES = 10 * 1024 * 1024;

/** Disclosed platform verification fee (configurable via env; shown before submission). */
export function getBankFeeConfig() {
  return {
    amountMinor: Number(process.env.BANK_VERIFICATION_FEE_MINOR ?? 500),
    currency: (process.env.BANK_VERIFICATION_FEE_CURRENCY ?? "USD").toUpperCase(),
    beneficiary: process.env.BANK_VERIFICATION_FEE_BENEFICIARY ?? "TraceAfrica Platform (hackathon demo account, no real bank)",
  };
}

export async function sha256HexOf(data: ArrayBuffer | string): Promise<string> {
  const bytes = typeof data === "string" ? new TextEncoder().encode(data) : new Uint8Array(data);
  return bytesToHex(new Uint8Array(await globalThis.crypto.subtle.digest("SHA-256", bytes)));
}

/** Deterministic decision document hash, committed on chain as `payment_reference`. */
export async function bankDecisionHash(input: {
  saleId: string;
  termsHash: string;
  submissionId: string;
  receiptSha256: string | null;
  sellerPaymentReference: string;
  feeReference: string;
  feeStatus: string;
  decision: "approved" | "rejected";
  reviewedBy: string;
  reviewedAt: string;
}): Promise<string> {
  return sha256HexOf(
    JSON.stringify(
      canonicalizeJsonValue({
        schema: "traceafrica.bank-review.v1",
        sale_id: input.saleId,
        terms_hash: input.termsHash,
        submission_id: input.submissionId,
        receipt_sha256: input.receiptSha256,
        seller_payment_reference: input.sellerPaymentReference,
        fee_reference: input.feeReference,
        fee_status: input.feeStatus,
        decision: input.decision,
        reviewed_by: input.reviewedBy,
        reviewed_at: input.reviewedAt,
      }),
    ),
  );
}

export async function logBankReview(entry: {
  submissionId: string;
  actorUserId: string;
  action: "evidence_submitted" | "fee_confirmed_simulated" | "approved" | "rejected" | "attested_onchain";
  note?: string | null;
  decisionHash?: string | null;
  txSignature?: string | null;
}) {
  await createSupabaseAdminClient().from("bank_review_events").insert({
    submission_id: entry.submissionId,
    actor_user_id: entry.actorUserId,
    action: entry.action,
    note: entry.note ?? null,
    decision_hash: entry.decisionHash ?? null,
    tx_signature: entry.txSignature ?? null,
  });
}

/** Admin queue: every submission with its sale, newest first. */
export async function listBankSubmissions() {
  const admin = createSupabaseAdminClient();
  const { data } = await admin
    .from("bank_payment_submissions")
    .select("*, sale:sales(id, batch_id, status, price_lamports, terms_hash, payment_tx, seller:organizations!sales_seller_organization_id_fkey(name), buyer:organizations!sales_buyer_organization_id_fkey(name))")
    .order("created_at", { ascending: false })
    .limit(100);
  const rows = data ?? [];
  return Promise.all(
    rows.map(async (row) => {
      let receiptUrl: string | null = null;
      if (row.receipt_storage_path) {
        const signed = await admin.storage.from(SALE_RECEIPTS_BUCKET).createSignedUrl(row.receipt_storage_path, 120);
        receiptUrl = signed.data?.signedUrl ?? null;
      }
      return { ...row, receiptUrl };
    }),
  );
}
