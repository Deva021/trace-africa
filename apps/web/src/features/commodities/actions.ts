"use server";

import { createHash, randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { authorizeOrganizationAction } from "@/features/organizations/server/memberships";
import { sourceLotErrorMessage } from "./errors";
import {
  EVIDENCE_MAX_BYTES,
  evidenceObjectPath,
  LOT_EVIDENCE_BUCKET,
  sanitizeEvidenceFilename,
  sniffEvidenceMimeType,
  EVIDENCE_EXTENSIONS,
} from "./evidence";
import {
  evidenceUploadSchema,
  SOURCE_LOT_FORM_FIELDS,
  sourceLotFieldErrors,
  sourceLotFormToInput,
  sourceLotInputSchema,
  toSourceLotRpcFields,
  type SourceLotFormValues,
} from "./schemas";

// Every action is reachable by a direct POST: each one re-authorizes the caller for
// the target organization (authorizeOrganizationAction re-reads the session and the
// current membership), validates input, and writes with the caller's own Supabase
// client so PostgreSQL RLS, column grants and validation triggers apply as well.

export type SourceLotFormState = {
  status: "idle" | "error";
  message?: string;
  fieldErrors?: Record<string, string>;
  values?: SourceLotFormValues;
};

export type EvidenceActionState = { status: "idle" | "error" | "success"; message?: string };

function text(formData: FormData, key: string): string | undefined {
  const value = formData.get(key);
  return typeof value === "string" ? value : undefined;
}

function formValues(formData: FormData): SourceLotFormValues {
  const values: SourceLotFormValues = {};
  for (const field of SOURCE_LOT_FORM_FIELDS) {
    const value = text(formData, field);
    if (value !== undefined) values[field] = value;
  }
  return values;
}

function lotPath(organizationId: string, batchId?: string) {
  return batchId ? `/org/${organizationId}/batches/${batchId}` : `/org/${organizationId}/batches`;
}

// ---------------------------------------------------------------- create / update

export async function createSourceLotAction(_previous: SourceLotFormState, formData: FormData): Promise<SourceLotFormState> {
  const values = formValues(formData);
  const auth = await authorizeOrganizationAction(text(formData, "organizationId"), "traceability.draft.create");
  if (!auth.ok) {
    return { status: "error", message: auth.error.message, values };
  }
  const requestId = z.uuid().safeParse(text(formData, "requestId"));
  if (!requestId.success) {
    return { status: "error", message: "This form has expired. Reload the page and try again.", values };
  }
  const parsed = sourceLotInputSchema.safeParse(sourceLotFormToInput(auth.organizationId, values));
  if (!parsed.success) {
    return { status: "error", message: "Check the highlighted fields.", fieldErrors: sourceLotFieldErrors(parsed.error), values };
  }

  // Ownership comes from the authorized organization id; the creator is set by the
  // database from auth.uid(). The request id makes retries return the same lot.
  const { data: batchId, error } = await auth.supabase.rpc("create_source_lot", {
    p_organization_id: auth.organizationId,
    p_request_id: requestId.data,
    p_commodity_code: parsed.data.commodityCode,
    ...toSourceLotRpcFields(parsed.data),
  });
  if (error || !batchId) {
    return { status: "error", message: sourceLotErrorMessage(error), values };
  }

  revalidatePath(lotPath(auth.organizationId));
  redirect(`${lotPath(auth.organizationId, batchId)}?created=1`);
}

export async function updateSourceLotAction(_previous: SourceLotFormState, formData: FormData): Promise<SourceLotFormState> {
  const values = formValues(formData);
  const auth = await authorizeOrganizationAction(text(formData, "organizationId"), "traceability.draft.edit");
  if (!auth.ok) {
    return { status: "error", message: auth.error.message, values };
  }
  const target = z.object({ batchId: z.uuid(), expectedUpdatedAt: z.string().min(1) }).safeParse({
    batchId: text(formData, "batchId"),
    expectedUpdatedAt: text(formData, "expectedUpdatedAt"),
  });
  if (!target.success) {
    return { status: "error", message: "This form has expired. Reload the page and try again.", values };
  }

  const { data: existing, error: loadError } = await auth.supabase
    .from("batches")
    .select("commodity_code, lifecycle_status")
    .eq("id", target.data.batchId)
    .eq("organization_id", auth.organizationId)
    .maybeSingle();
  if (loadError) {
    return { status: "error", message: sourceLotErrorMessage(loadError), values };
  }
  if (!existing || existing.lifecycle_status !== "draft") {
    return { status: "error", message: sourceLotErrorMessage({ code: "TA110" }), values };
  }
  // The commodity of a lot never changes; validate against the stored one.
  const parsed = sourceLotInputSchema.safeParse(
    sourceLotFormToInput(auth.organizationId, { ...values, commodityCode: existing.commodity_code }),
  );
  if (!parsed.success) {
    return { status: "error", message: "Check the highlighted fields.", fieldErrors: sourceLotFieldErrors(parsed.error), values };
  }

  const { p_reference, ...fields } = toSourceLotRpcFields(parsed.data);
  const { error } = await auth.supabase.rpc("update_source_lot", {
    p_batch_id: target.data.batchId,
    p_expected_updated_at: target.data.expectedUpdatedAt,
    p_reference: p_reference ?? "",
    ...fields,
  });
  if (error) {
    return { status: "error", message: sourceLotErrorMessage(error), values };
  }

  // Declared sources removed in the form are deleted separately (RLS-checked).
  const kept = parsed.data.sources.flatMap((source) => (source.id ? [source.id] : []));
  let removal = auth.supabase
    .from("batch_source_declarations")
    .delete()
    .eq("batch_id", target.data.batchId)
    .eq("organization_id", auth.organizationId);
  if (kept.length > 0) {
    removal = removal.not("id", "in", `(${kept.join(",")})`);
  }
  const { error: removalError } = await removal;

  revalidatePath(lotPath(auth.organizationId));
  revalidatePath(lotPath(auth.organizationId, target.data.batchId));
  redirect(`${lotPath(auth.organizationId, target.data.batchId)}?${removalError ? "sourcesNotRemoved=1" : "saved=1"}`);
}

// ---------------------------------------------------------------- evidence

/**
 * Upload order: validate → store the file under a fresh random name → record its
 * metadata. If recording fails, the stored file is removed again, so no
 * attachment ever appears without a file and failures are never reported as
 * success. The database independently rejects metadata for missing or mismatched
 * files (TA107/TA108).
 */
export async function uploadEvidenceAction(formData: FormData): Promise<EvidenceActionState> {
  const auth = await authorizeOrganizationAction(text(formData, "organizationId"), "traceability.draft.edit");
  if (!auth.ok) {
    return { status: "error", message: auth.error.message };
  }
  const parsed = evidenceUploadSchema.safeParse({
    organizationId: auth.organizationId,
    batchId: text(formData, "batchId"),
    documentType: text(formData, "documentType"),
    description: text(formData, "description"),
    sourceDeclarationId: text(formData, "sourceDeclarationId"),
  });
  if (!parsed.success) {
    return { status: "error", message: parsed.error.issues[0]?.message ?? "Check the form and try again." };
  }
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return { status: "error", message: "Choose a file to upload." };
  }
  if (file.size > EVIDENCE_MAX_BYTES) {
    return { status: "error", message: "The file is larger than 10 MB." };
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const mimeType = sniffEvidenceMimeType(bytes);
  if (!mimeType) {
    return { status: "error", message: "Only PDF, JPEG, PNG and WebP files can be attached." };
  }
  if (file.type && file.type in EVIDENCE_EXTENSIONS && file.type !== mimeType) {
    return { status: "error", message: "The file's contents do not match its type. Export it again and retry." };
  }

  const { data: lot, error: lotError } = await auth.supabase
    .from("batches")
    .select("id, lifecycle_status")
    .eq("id", parsed.data.batchId)
    .eq("organization_id", auth.organizationId)
    .maybeSingle();
  if (lotError) {
    return { status: "error", message: sourceLotErrorMessage(lotError) };
  }
  if (!lot || lot.lifecycle_status !== "draft") {
    return { status: "error", message: sourceLotErrorMessage({ code: "TA110" }) };
  }

  const evidenceId = randomUUID();
  const path = evidenceObjectPath(auth.organizationId, lot.id, evidenceId, mimeType);
  const stored = await auth.supabase.storage.from(LOT_EVIDENCE_BUCKET).upload(path, bytes, {
    contentType: mimeType,
    upsert: false,
    cacheControl: "private, max-age=0",
  });
  if (stored.error) {
    return { status: "error", message: "The file could not be uploaded, so nothing was attached. Try again." };
  }

  const { error: recordError } = await auth.supabase.from("evidence_documents").insert({
    id: evidenceId,
    organization_id: auth.organizationId,
    batch_id: lot.id,
    source_declaration_id: parsed.data.sourceDeclarationId ?? null,
    document_type: parsed.data.documentType,
    storage_path: path,
    original_filename: sanitizeEvidenceFilename(file.name, mimeType),
    mime_type: mimeType,
    size_bytes: bytes.byteLength,
    content_sha256: `\\x${createHash("sha256").update(bytes).digest("hex")}`,
    description: parsed.data.description ?? null,
  });
  if (recordError) {
    await auth.supabase.storage.from(LOT_EVIDENCE_BUCKET).remove([path]);
    return { status: "error", message: sourceLotErrorMessage(recordError) };
  }

  revalidatePath(lotPath(auth.organizationId, lot.id));
  return { status: "success", message: "Evidence attached." };
}

export async function deleteEvidenceAction(_previous: EvidenceActionState, formData: FormData): Promise<EvidenceActionState> {
  const auth = await authorizeOrganizationAction(text(formData, "organizationId"), "traceability.draft.edit");
  if (!auth.ok) {
    return { status: "error", message: auth.error.message };
  }
  const evidenceId = z.uuid().safeParse(text(formData, "evidenceId"));
  if (!evidenceId.success) {
    return { status: "error", message: "Evidence not found." };
  }

  // The metadata row is the record of the attachment; delete it first (RLS allows
  // this only for Owners/Editors while the lot is a draft), then the file.
  const { data: removed, error } = await auth.supabase
    .from("evidence_documents")
    .delete()
    .eq("id", evidenceId.data)
    .eq("organization_id", auth.organizationId)
    .select("storage_path, batch_id");
  if (error) {
    return { status: "error", message: sourceLotErrorMessage(error) };
  }
  const row = removed?.[0];
  if (!row) {
    return { status: "error", message: "Evidence not found, or the lot can no longer be changed." };
  }
  const { error: fileError } = await auth.supabase.storage.from(LOT_EVIDENCE_BUCKET).remove([row.storage_path]);

  revalidatePath(lotPath(auth.organizationId, row.batch_id));
  return fileError
    ? { status: "success", message: "Evidence removed from the lot. The stored private file could not be deleted yet; it is no longer listed for this lot." }
    : { status: "success", message: "Evidence removed." };
}
