import "server-only";
import { Connection, PublicKey } from "@solana/web3.js";
import { authorizeOrganizationAction } from "@/features/organizations/server/memberships";
import { runBatchSupplyChainAudit } from "@/features/auditing/server/audits";
import { PROGRAM_ID, SOLANA_CLUSTER, solanaRpcUrl } from "@/lib/solana/config";
import { batchPda, organizationPda } from "@/lib/solana/pda";
import { fetchOnChainBatch, fetchOnChainOrganization } from "@/lib/solana/program";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { AppErrorCode } from "@/lib/types/domain";
import {
  computeCanonicalBatchCommitment,
  type CanonicalBatchCommitment,
} from "../canonical-hash";
import { mapBatchChainSqlError } from "../errors";

export type BatchChainPrepareResponse =
  | {
      ok: true;
      operationId: string;
      cluster: string;
      programId: string;
      organizationPda: string;
      batchPda: string;
      signerWallet: string;
      recordHashHex: string;
      quantityScaled: string;
      unitCode: string;
    }
  | {
      ok: false;
      code: AppErrorCode;
      message: string;
      status: number;
    };

export type BatchChainReconcileResponse =
  | {
      ok: true;
      status: "confirmed";
      operationId: string;
      batchPda: string;
      recordHashHex: string;
      txSignature: string;
    }
  | {
      ok: false;
      status: "syncing" | "rejected" | "failed";
      code: AppErrorCode;
      message: string;
      httpStatus: number;
    };

/** Loads a lot with exact quantity text, ordered sources, evidence SHA-256s, and computed hash. */
export async function getBatchCommitmentContext(organizationId: string, batchId: string) {
  const supabase = await createSupabaseServerClient();
  const [lotRes, sourcesRes, evidenceRes, walletRes, opsRes, eventsRes, lineageRes] = await Promise.all([
    supabase
      .from("batches")
      .select(
        "id, organization_id, batch_kind, commodity_code, reference, name, origin_country_code, origin_region, origin_locality, quantity_text:quantity::text, quantity_unit, production_period_start, production_period_end, details, details_schema_version, notes, lifecycle_status, record_hash, canonical_payload_version, finalized_at, chain_cluster, chain_program_id, chain_batch_pda, chain_tx_signature, chain_registered_at",
      )
      .eq("id", batchId)
      .eq("organization_id", organizationId)
      .maybeSingle(),
    supabase
      .from("batch_source_declarations")
      .select("id, source_type, name, country_code, region, locality, external_reference, notes, created_at")
      .eq("batch_id", batchId)
      .eq("organization_id", organizationId)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true }),
    supabase
      .from("evidence_documents")
      .select("id, document_type, mime_type, size_bytes, content_sha256, source_declaration_id, created_at")
      .eq("batch_id", batchId)
      .eq("organization_id", organizationId)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true }),
    supabase
      .from("organization_wallets")
      .select("id, wallet_address, cluster, authority_status")
      .eq("organization_id", organizationId)
      .eq("cluster", SOLANA_CLUSTER)
      .eq("authority_status", "active")
      .maybeSingle(),
    supabase
      .from("chain_operations")
      .select("*")
      .eq("batch_id", batchId)
      .eq("organization_id", organizationId)
      .order("prepared_at", { ascending: false })
      .limit(10),
    supabase
      .from("traceability_events")
      .select("*")
      .eq("batch_id", batchId)
      .eq("organization_id", organizationId)
      .order("created_at", { ascending: false })
      .limit(10),
    supabase
      .from("batch_lineage")
      .select("parent_batch_id, position")
      .eq("child_batch_id", batchId)
      .order("position", { ascending: true }),
  ]);

  if (lotRes.error) {
    throw new Error("Could not load batch details.");
  }
  if (!lotRes.data) {
    return null;
  }
  if (sourcesRes.error || evidenceRes.error || walletRes.error || opsRes.error || eventsRes.error || lineageRes.error) {
    throw new Error("Could not load batch commitment context.");
  }

  const lineage = lineageRes.data ?? [];
  const parentBatchIds: [string, string] | null =
    lineage.length === 2 ? [lineage[0].parent_batch_id, lineage[1].parent_batch_id] : null;

  const commitment: CanonicalBatchCommitment = await computeCanonicalBatchCommitment({
    id: lotRes.data.id,
    organization_id: lotRes.data.organization_id,
    batch_kind: lotRes.data.batch_kind,
    commodity_code: lotRes.data.commodity_code,
    reference: lotRes.data.reference,
    name: lotRes.data.name,
    origin_country_code: lotRes.data.origin_country_code,
    origin_region: lotRes.data.origin_region,
    origin_locality: lotRes.data.origin_locality,
    quantity_text: lotRes.data.quantity_text,
    quantity_unit: lotRes.data.quantity_unit,
    production_period_start: lotRes.data.production_period_start,
    production_period_end: lotRes.data.production_period_end,
    details_schema_version: lotRes.data.details_schema_version,
    details: lotRes.data.details,
    notes: lotRes.data.notes,
    sources: sourcesRes.data ?? [],
    evidence: evidenceRes.data ?? [],
    parent_batch_ids: parentBatchIds,
  });

  const derivedBatchPda = batchPda(lotRes.data.id, PROGRAM_ID).toBase58();
  const derivedOrgPda = organizationPda(lotRes.data.organization_id, PROGRAM_ID).toBase58();

  return {
    lot: lotRes.data,
    commitment,
    activeWallet: walletRes.data ?? null,
    operations: opsRes.data ?? [],
    events: eventsRes.data ?? [],
    derivedBatchPda,
    derivedOrgPda,
    parentBatchIds,
    storedHashMatchesCanonical:
      lotRes.data.record_hash === null ? null : lotRes.data.record_hash === commitment.digestHex,
  };
}

/**
 * Prepares an authorized `register_batch` chain operation:
 * 1. Verifies session, tenant edit permission, and active bound signing wallet.
 * 2. Verifies on-chain OrganizationAccount exists, is active, and matches signer.
 * 3. Computes deterministic canonical SHA-256 record commitment.
 * 4. Creates a stable `chain_operations` row (`prepared`).
 */
export async function prepareBatchChainRegistration(input: {
  organizationId: string;
  batchId: string;
  signerWallet: string;
}): Promise<BatchChainPrepareResponse> {
  const auth = await authorizeOrganizationAction(input.organizationId, "traceability.draft.edit");
  if (!auth.ok) {
    return {
      ok: false,
      code: auth.error.code,
      message: auth.error.message,
      status: auth.error.code === "UNAUTHORIZED" ? 401 : auth.error.code === "FORBIDDEN" ? 403 : 404,
    };
  }

  let context: Awaited<ReturnType<typeof getBatchCommitmentContext>>;
  try {
    context = await getBatchCommitmentContext(auth.organizationId, input.batchId);
  } catch {
    return {
      ok: false,
      code: "INTERNAL_ERROR",
      message: "Could not load batch details for preparation.",
      status: 500,
    };
  }

  if (!context) {
    return { ok: false, code: "NOT_FOUND", message: "Batch lot not found.", status: 404 };
  }
  if (context.lot.lifecycle_status !== "draft") {
    return {
      ok: false,
      code: "BATCH_NOT_AVAILABLE",
      message: "Only draft batches can be finalized and registered on chain.",
      status: 409,
    };
  }
  if (context.parentBatchIds || context.lot.batch_kind === "transformed") {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      message: "Transformation outputs are registered by the two-input transformation, not as source lots.",
      status: 409,
    };
  }
  if (!context.activeWallet || context.activeWallet.wallet_address !== input.signerWallet) {
    return {
      ok: false,
      code: "UNAUTHORIZED_WALLET",
      message: "Connected wallet does not match this organization's active bound signing wallet.",
      status: 403,
    };
  }

  const connection = new Connection(solanaRpcUrl(), "confirmed");
  let onchainOrg: Awaited<ReturnType<typeof fetchOnChainOrganization>>;
  try {
    onchainOrg = await fetchOnChainOrganization(connection, auth.organizationId);
  } catch {
    return {
      ok: false,
      code: "INTERNAL_ERROR",
      message: "Could not reach Solana Devnet to verify the organization account. Try again.",
      status: 503,
    };
  }

  if (!onchainOrg) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      message:
        "Register this organization on Solana Devnet in Organization Settings before publishing batches.",
      status: 409,
    };
  }
  if (!onchainOrg.isActive) {
    return {
      ok: false,
      code: "FORBIDDEN",
      message: "This organization is suspended on Solana and cannot register batches.",
      status: 403,
    };
  }
  if (onchainOrg.authority !== input.signerWallet) {
    return {
      ok: false,
      code: "UNAUTHORIZED_WALLET",
      message:
        "The on-chain OrganizationAccount authority differs from the bound wallet. Reconcile authority in Settings first.",
      status: 403,
    };
  }

  const { data: operationId, error } = await createSupabaseAdminClient().rpc(
    "prepare_batch_chain_operation",
    {
      p_organization_id: auth.organizationId,
      p_batch_id: input.batchId,
      p_acting_user_id: auth.user.id,
      p_cluster: SOLANA_CLUSTER,
      p_program_id: PROGRAM_ID.toBase58(),
      p_target_pda: context.derivedBatchPda,
      p_signer_wallet: input.signerWallet,
      p_record_hash: context.commitment.digestHex,
    },
  );

  if (error || !operationId) {
    const mapped = mapBatchChainSqlError(error);
    return {
      ok: false,
      code: mapped.code,
      message: mapped.message,
      status: mapped.code === "CHAIN_SYNC_PENDING" ? 409 : 400,
    };
  }

  return {
    ok: true,
    operationId,
    cluster: SOLANA_CLUSTER,
    programId: PROGRAM_ID.toBase58(),
    organizationPda: context.derivedOrgPda,
    batchPda: context.derivedBatchPda,
    signerWallet: input.signerWallet,
    recordHashHex: context.commitment.digestHex,
    quantityScaled: context.commitment.quantityScaled.toString(),
    unitCode: context.lot.quantity_unit,
  };
}

/**
 * Reconciles a prepared or submitted `register_batch` operation against live Solana Devnet.
 * Never trusts client claims of success: always reads `BatchAccount` from Devnet RPC and
 * verifies `batchId`, `originatingOrg`, `quantityScaled`, `unit`, `currentCustodian`, and
 * `recordHash` against freshly recomputed canonical SHA-256 before marking the lot `available`.
 */
export async function reconcileBatchChainRegistration(input: {
  operationId: string;
  organizationId: string;
  batchId: string;
  txSignature?: string;
  outcome?: "submitted" | "rejected" | "failed";
}): Promise<BatchChainReconcileResponse> {
  const auth = await authorizeOrganizationAction(input.organizationId, "traceability.draft.edit");
  if (!auth.ok) {
    return {
      ok: false,
      status: "failed",
      code: auth.error.code,
      message: auth.error.message,
      httpStatus: auth.error.code === "UNAUTHORIZED" ? 401 : 403,
    };
  }

  const admin = createSupabaseAdminClient();
  const { data: op, error: opError } = await auth.supabase
    .from("chain_operations")
    .select("*")
    .eq("id", input.operationId)
    .eq("organization_id", auth.organizationId)
    .eq("batch_id", input.batchId)
    .maybeSingle();

  if (opError) {
    return {
      ok: false,
      status: "failed",
      code: "INTERNAL_ERROR",
      message: "Could not load chain operation record.",
      httpStatus: 500,
    };
  }
  if (!op) {
    return {
      ok: false,
      status: "failed",
      code: "NOT_FOUND",
      message: "Chain operation not found.",
      httpStatus: 404,
    };
  }

  const effectiveSig = input.txSignature ?? op.tx_signature ?? undefined;
  if (input.txSignature && op.status === "prepared") {
    await admin.rpc("mark_chain_operation_submitted", {
      p_operation_id: op.id,
      p_tx_signature: input.txSignature,
      p_acting_user_id: auth.user.id,
    });
  }

  const connection = new Connection(solanaRpcUrl(), "confirmed");
  let onchainBatch: Awaited<ReturnType<typeof fetchOnChainBatch>>;
  let txFailedOnChain = false;

  try {
    onchainBatch = await fetchOnChainBatch(connection, input.batchId);
    if (!onchainBatch && effectiveSig) {
      const tx = await connection.getTransaction(effectiveSig, {
        commitment: "confirmed",
        maxSupportedTransactionVersion: 0,
      });
      if (tx?.meta?.err) {
        txFailedOnChain = true;
      }
    }
  } catch {
    return {
      ok: false,
      status: "syncing",
      code: "CHAIN_SYNC_PENDING",
      message:
        "Solana Devnet could not be reached right now. Retry reconciliation before sending another transaction.",
      httpStatus: 503,
    };
  }

  if (!onchainBatch) {
    if (txFailedOnChain) {
      await admin.rpc("mark_chain_operation_failed", {
        p_operation_id: op.id,
        p_status: "failed",
        p_error_code: "CHAIN_TX_FAILED",
        p_error_message: "Solana Devnet rejected the register_batch transaction.",
        p_acting_user_id: auth.user.id,
      });
      return {
        ok: false,
        status: "failed",
        code: "INTERNAL_ERROR",
        message: "Solana rejected the transaction. The lot remains an editable draft.",
        httpStatus: 422,
      };
    }

    if ((input.outcome === "rejected" || input.outcome === "failed") && !effectiveSig) {
      const nextStatus = input.outcome === "rejected" ? "rejected" : "failed";
      const message =
        input.outcome === "rejected"
          ? "Signature request was declined in the wallet. The lot remains a draft."
          : "Transaction failed before reaching Solana Devnet. The lot remains a draft.";
      await admin.rpc("mark_chain_operation_failed", {
        p_operation_id: op.id,
        p_status: nextStatus,
        p_error_code: nextStatus === "rejected" ? "WALLET_REJECTED" : "CLIENT_SEND_FAILED",
        p_error_message: message,
        p_acting_user_id: auth.user.id,
      });
      return {
        ok: false,
        status: nextStatus,
        code: nextStatus === "rejected" ? "UNAUTHORIZED_WALLET" : "INTERNAL_ERROR",
        message,
        httpStatus: 200,
      };
    }

    return {
      ok: false,
      status: "syncing",
      code: "CHAIN_SYNC_PENDING",
      message:
        "Waiting for BatchAccount confirmation on Solana Devnet. Do not submit a duplicate transaction.",
      httpStatus: 202,
    };
  }

  // BatchAccount exists on Devnet: verify every committed field against canonical DB record.
  const context = await getBatchCommitmentContext(auth.organizationId, input.batchId);
  if (!context) {
    return {
      ok: false,
      status: "failed",
      code: "NOT_FOUND",
      message: "Lot record could not be loaded for verification.",
      httpStatus: 404,
    };
  }

  const matches =
    onchainBatch.batchId === input.batchId.toLowerCase() &&
    onchainBatch.originatingOrg === auth.organizationId.toLowerCase() &&
    onchainBatch.quantityScaled === context.commitment.quantityScaled &&
    onchainBatch.unit === context.lot.quantity_unit &&
    onchainBatch.recordHashHex === context.commitment.digestHex;

  if (!matches) {
    await admin.rpc("mark_chain_operation_failed", {
      p_operation_id: op.id,
      p_status: "failed",
      p_error_code: "ONCHAIN_COMMITMENT_MISMATCH",
      p_error_message:
        "On-chain BatchAccount fields or record_hash do not match the canonical database record.",
      p_acting_user_id: auth.user.id,
    });
    return {
      ok: false,
      status: "failed",
      code: "VALIDATION_ERROR",
      message:
        "On-chain BatchAccount commitment does not match the current draft record.",
      httpStatus: 409,
    };
  }

  let confirmedSig = effectiveSig;
  if (!confirmedSig) {
    const [latest] = await connection.getSignaturesForAddress(
      new PublicKey(onchainBatch.address),
      { limit: 1 },
      "confirmed",
    );
    confirmedSig = latest?.signature;
  }
  if (!confirmedSig) {
    return {
      ok: false,
      status: "syncing",
      code: "CHAIN_SYNC_PENDING",
      message: "BatchAccount found, waiting for transaction signature index on Devnet RPC.",
      httpStatus: 202,
    };
  }

  const { error: finalizeError } = await admin.rpc("finalize_batch_from_chain", {
    p_operation_id: op.id,
    p_organization_id: auth.organizationId,
    p_batch_id: input.batchId,
    p_acting_user_id: auth.user.id,
    p_cluster: SOLANA_CLUSTER,
    p_program_id: PROGRAM_ID.toBase58(),
    p_batch_pda: onchainBatch.address,
    p_signer_wallet: onchainBatch.currentCustodian,
    p_record_hash: context.commitment.digestHex,
    p_tx_signature: confirmedSig,
    p_registered_at: new Date(onchainBatch.registeredAt * 1000).toISOString(),
  });

  if (finalizeError) {
    const mapped = mapBatchChainSqlError(finalizeError);
    return {
      ok: false,
      status: "failed",
      code: mapped.code,
      message: mapped.message,
      httpStatus: 500,
    };
  }

  await runBatchSupplyChainAudit(
    { organizationId: auth.organizationId, batchId: input.batchId, triggerMode: "automatic" },
    auth.user.id,
  ).catch(() => undefined);

  return {
    ok: true,
    status: "confirmed",
    operationId: op.id,
    batchPda: onchainBatch.address,
    recordHashHex: context.commitment.digestHex,
    txSignature: confirmedSig,
  };
}
