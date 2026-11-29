"use server";

import { revalidatePath } from "next/cache";
import { authorizeOrganizationAction } from "@/features/organizations/server/memberships";

export type CorrectionState = { ok: boolean; message: string } | null;

const FIELDS = ["name", "notes", "origin_region", "origin_locality"] as const;

/**
 * T2.4: append a versioned correction to a PUBLISHED lot. The original row, quantity and
 * on-chain commitment are never modified; the DB function also flags all descendants.
 */
export async function appendCorrection(_prev: CorrectionState, form: FormData): Promise<CorrectionState> {
  const auth = await authorizeOrganizationAction(form.get("organizationId"), "traceability.draft.edit");
  if (!auth.ok) return { ok: false, message: auth.error.message };
  const batchId = String(form.get("batchId") ?? "");
  const corrections: Record<string, string> = {};
  for (const field of FIELDS) {
    const value = String(form.get(field) ?? "").trim();
    if (value) corrections[field] = value;
  }
  const reason = String(form.get("reason") ?? "").trim();
  if (Object.keys(corrections).length === 0) return { ok: false, message: "Enter at least one corrected value." };
  if (reason.length < 5) return { ok: false, message: "Explain the correction (at least 5 characters)." };
  const { error } = await auth.supabase.rpc("append_batch_correction", {
    p_batch_id: batchId,
    p_corrections: corrections,
    p_reason: reason,
  });
  if (error) return { ok: false, message: error.message };
  revalidatePath(`/org/${auth.organizationId}/batches/${batchId}/corrections`);
  return { ok: true, message: "Correction recorded as a new version. The original record and its on-chain commitment are unchanged." };
}
