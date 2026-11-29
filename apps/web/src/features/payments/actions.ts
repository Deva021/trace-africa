"use server";

import { revalidatePath } from "next/cache";
import { authorizePlatformAdminAction } from "@/features/administration/server/platform-admin";
import { authorizeOrganizationAction } from "@/features/organizations/server/memberships";
import { fetchOnChainSale } from "@/lib/solana/program";
import { serverConnection } from "@/lib/solana/server-sync";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  RECEIPT_MAX_BYTES,
  RECEIPT_MIME_TYPES,
  SALE_RECEIPTS_BUCKET,
  bankDecisionHash,
  getBankFeeConfig,
  logBankReview,
  sha256HexOf,
} from "./server/bank";

export type BankActionState = { ok: boolean; message: string } | null;

/** T3.2: buyer submits seller-payment evidence. This NEVER marks the sale paid. */
export async function submitBankPayment(_prev: BankActionState, form: FormData): Promise<BankActionState> {
  const auth = await authorizeOrganizationAction(form.get("organizationId"), "traceability.draft.edit");
  if (!auth.ok) return { ok: false, message: auth.error.message };
  const saleId = String(form.get("saleId") ?? "");
  const beneficiary = String(form.get("sellerBeneficiary") ?? "").trim();
  const reference = String(form.get("sellerPaymentReference") ?? "").trim();
  const receipt = form.get("receipt");
  if (beneficiary.length < 2 || reference.length < 2) return { ok: false, message: "Enter the seller beneficiary and your bank payment reference." };
  if (!(receipt instanceof File) || receipt.size === 0) return { ok: false, message: "Attach the bank receipt (PDF, PNG or JPEG)." };
  if (!RECEIPT_MIME_TYPES.includes(receipt.type as (typeof RECEIPT_MIME_TYPES)[number]) || receipt.size > RECEIPT_MAX_BYTES) {
    return { ok: false, message: "Receipt must be a PDF, PNG or JPEG up to 10 MB." };
  }

  const admin = createSupabaseAdminClient();
  const { data: sale } = await admin.from("sales").select("*").eq("id", saleId).maybeSingle();
  if (!sale || sale.buyer_organization_id !== auth.organizationId) return { ok: false, message: "Only the buyer can submit payment evidence." };
  if (sale.payment_method !== "bank") return { ok: false, message: "This sale is settled in SOL, not by bank transfer." };
  const onchain = await fetchOnChainSale(serverConnection(), saleId);
  if (!onchain || onchain.status !== "accepted") return { ok: false, message: "The sale must be accepted on chain and unpaid." };

  const buffer = await receipt.arrayBuffer();
  const receiptSha = await sha256HexOf(buffer);
  const ext = receipt.type === "application/pdf" ? "pdf" : receipt.type === "image/png" ? "png" : "jpg";
  const path = `${saleId}/${globalThis.crypto.randomUUID()}.${ext}`;
  const upload = await admin.storage.from(SALE_RECEIPTS_BUCKET).upload(path, buffer, { contentType: receipt.type, upsert: false });
  if (upload.error) return { ok: false, message: `Receipt upload failed: ${upload.error.message}` };

  const fee = getBankFeeConfig();
  const { data: row, error } = await admin
    .from("bank_payment_submissions")
    .insert({
      sale_id: saleId,
      seller_beneficiary: beneficiary,
      seller_payment_reference: reference,
      receipt_storage_path: path,
      receipt_sha256: receiptSha,
      fee_beneficiary: fee.beneficiary,
      fee_reference: `TA-FEE-${saleId.slice(0, 8).toUpperCase()}`,
      fee_amount_minor: fee.amountMinor,
      fee_currency: fee.currency,
      submitted_by: auth.user.id,
    })
    .select("id")
    .single();
  if (error || !row) {
    await admin.storage.from(SALE_RECEIPTS_BUCKET).remove([path]);
    return { ok: false, message: error?.code === "23505" ? "Evidence was already submitted for this sale." : (error?.message ?? "Could not save evidence.") };
  }
  await logBankReview({ submissionId: row.id, actorUserId: auth.user.id, action: "evidence_submitted" });
  revalidatePath(`/org/${auth.organizationId}/sales`);
  return { ok: true, message: "Evidence submitted. The sale stays unpaid until the platform confirms the fee, reviews the evidence and attests on chain." };
}

/** T3.2 hackathon SIMULATION: marks the verification fee confirmed. Clearly labelled as simulated. */
export async function simulateFeeConfirmation(form: FormData): Promise<void> {
  const auth = await authorizePlatformAdminAction();
  if (!auth.ok) return;
  const id = String(form.get("submissionId") ?? "");
  const admin = createSupabaseAdminClient();
  const { error } = await admin
    .from("bank_payment_submissions")
    .update({ fee_status: "confirmed_simulated", fee_confirmed_at: new Date().toISOString(), review_status: "ready_for_review" })
    .eq("id", id)
    .eq("fee_status", "unpaid");
  if (!error) {
    await logBankReview({ submissionId: id, actorUserId: auth.user.id, action: "fee_confirmed_simulated", note: "SIMULATED fee confirmation (hackathon demo, no bank contacted)" });
  }
  revalidatePath("/admin/bank-reviews");
}

/** T3.3: audited approve/reject. Approval computes the decision hash the admin wallet attests on chain. */
export async function decideBankPayment(form: FormData): Promise<void> {
  const auth = await authorizePlatformAdminAction();
  if (!auth.ok) return;
  const id = String(form.get("submissionId") ?? "");
  const decision = form.get("decision") === "approved" ? "approved" : "rejected";
  const note = String(form.get("note") ?? "").trim() || null;
  const admin = createSupabaseAdminClient();
  const { data: sub } = await admin.from("bank_payment_submissions").select("*, sale:sales(id, terms_hash)").eq("id", id).maybeSingle();
  if (!sub || sub.review_status !== "ready_for_review" || !sub.sale) return;
  const reviewedAt = new Date().toISOString();
  const saleRow = Array.isArray(sub.sale) ? sub.sale[0] : sub.sale;
  const decisionHash = await bankDecisionHash({
    saleId: saleRow.id,
    termsHash: saleRow.terms_hash,
    submissionId: sub.id,
    receiptSha256: sub.receipt_sha256,
    sellerPaymentReference: sub.seller_payment_reference,
    feeReference: sub.fee_reference,
    feeStatus: sub.fee_status,
    decision,
    reviewedBy: auth.user.id,
    reviewedAt,
  });
  const { error } = await admin
    .from("bank_payment_submissions")
    .update({ review_status: decision, reviewed_by: auth.user.id, reviewed_at: reviewedAt, review_note: note, decision_hash: decisionHash })
    .eq("id", id)
    .eq("review_status", "ready_for_review");
  if (!error) await logBankReview({ submissionId: id, actorUserId: auth.user.id, action: decision, note, decisionHash });
  revalidatePath("/admin/bank-reviews");
}
