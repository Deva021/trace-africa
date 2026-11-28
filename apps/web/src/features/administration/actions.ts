"use server";

import { revalidatePath } from "next/cache";
import { authorizeOrganizationAction } from "@/features/organizations/server/memberships";
import { administrationErrorMessage } from "./errors";
import {
  adminLifecycleSchema,
  adminReviewDecisionSchema,
  adminRevokeVerificationSchema,
  verificationSubmissionSchema,
  withdrawVerificationSchema,
} from "./schemas";
import { authorizePlatformAdminAction } from "./server/platform-admin";

export type VerificationActionState = {
  status: "idle" | "error" | "success";
  message?: string;
};

function text(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

// ---------------------------------------------------------------------------
// Organization Owner actions (submit / withdraw verification request)
// ---------------------------------------------------------------------------

export async function submitVerificationAction(
  _previous: VerificationActionState,
  formData: FormData,
): Promise<VerificationActionState> {
  const auth = await authorizeOrganizationAction(
    text(formData, "organizationId"),
    "organization.editIdentity",
  );
  if (!auth.ok) {
    return { status: "error", message: auth.error.message };
  }

  let parsedEvidence: unknown = [];
  const rawEvidence = text(formData, "evidenceJson");
  if (rawEvidence) {
    try {
      parsedEvidence = JSON.parse(rawEvidence);
    } catch {
      return {
        status: "error",
        message: "Evidence attachment payload was invalid. Re-attach your files and try again.",
      };
    }
  }

  const parsed = verificationSubmissionSchema.safeParse({
    organizationId: auth.organizationId,
    submissionNotes: text(formData, "submissionNotes"),
    evidence: parsedEvidence,
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? "Check your verification details and try again.",
    };
  }

  const { error } = await auth.supabase.rpc("submit_organization_verification", {
    p_organization_id: auth.organizationId,
    p_submission_notes: parsed.data.submissionNotes ?? undefined,
    p_evidence: parsed.data.evidence,
  });

  if (error) {
    return { status: "error", message: administrationErrorMessage(error) };
  }

  revalidatePath("/", "layout");
  revalidatePath(`/org/${auth.organizationId}`, "layout");
  revalidatePath(`/org/${auth.organizationId}/verification`);
  revalidatePath("/admin", "layout");
  return {
    status: "success",
    message: "Verification request submitted for platform review.",
  };
}

export async function withdrawVerificationAction(
  _previous: VerificationActionState,
  formData: FormData,
): Promise<VerificationActionState> {
  const auth = await authorizeOrganizationAction(
    text(formData, "organizationId"),
    "organization.editIdentity",
  );
  if (!auth.ok) {
    return { status: "error", message: auth.error.message };
  }

  const parsed = withdrawVerificationSchema.safeParse({
    organizationId: auth.organizationId,
    verificationId: text(formData, "verificationId"),
  });
  if (!parsed.success) {
    return { status: "error", message: "Verification request was not found." };
  }

  const { error } = await auth.supabase.rpc("withdraw_organization_verification", {
    p_verification_id: parsed.data.verificationId,
  });

  if (error) {
    return { status: "error", message: administrationErrorMessage(error) };
  }

  revalidatePath("/", "layout");
  revalidatePath(`/org/${auth.organizationId}`, "layout");
  revalidatePath(`/org/${auth.organizationId}/verification`);
  revalidatePath("/admin", "layout");
  return {
    status: "success",
    message: "Verification request withdrawn.",
  };
}

// ---------------------------------------------------------------------------
// Platform Admin actions (review / approve / reject / revoke / lifecycle)
// ---------------------------------------------------------------------------

export async function reviewVerificationAction(
  _previous: VerificationActionState,
  formData: FormData,
): Promise<VerificationActionState> {
  const auth = await authorizePlatformAdminAction();
  if (!auth.ok) {
    return { status: "error", message: auth.error.message };
  }

  const parsed = adminReviewDecisionSchema.safeParse({
    organizationId: text(formData, "organizationId"),
    verificationId: text(formData, "verificationId"),
    decision: text(formData, "decision"),
    reason: text(formData, "reason"),
  });
  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? "Check your review reason and try again.",
    };
  }

  const { error } = await auth.supabase.rpc("admin_review_organization_verification", {
    p_verification_id: parsed.data.verificationId,
    p_decision: parsed.data.decision,
    p_reason: parsed.data.reason,
  });

  if (error) {
    return { status: "error", message: administrationErrorMessage(error) };
  }

  revalidatePath("/admin", "layout");
  revalidatePath("/admin/organizations");
  revalidatePath(`/admin/organizations/${parsed.data.organizationId}`);
  revalidatePath("/admin/audit-log");
  revalidatePath(`/org/${parsed.data.organizationId}`, "layout");
  revalidatePath(`/org/${parsed.data.organizationId}/verification`);

  const label =
    parsed.data.decision === "approve"
      ? "Organization verified and logged to admin audit trail."
      : parsed.data.decision === "reject"
        ? "Verification request rejected with reason logged."
        : "Verification request marked under review.";

  return { status: "success", message: label };
}

export async function revokeVerificationAction(
  _previous: VerificationActionState,
  formData: FormData,
): Promise<VerificationActionState> {
  const auth = await authorizePlatformAdminAction();
  if (!auth.ok) {
    return { status: "error", message: auth.error.message };
  }

  const parsed = adminRevokeVerificationSchema.safeParse({
    organizationId: text(formData, "organizationId"),
    reason: text(formData, "reason"),
  });
  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? "Provide a valid revocation reason.",
    };
  }

  const { error } = await auth.supabase.rpc("admin_revoke_organization_verification", {
    p_organization_id: parsed.data.organizationId,
    p_reason: parsed.data.reason,
  });

  if (error) {
    return { status: "error", message: administrationErrorMessage(error) };
  }

  revalidatePath("/admin", "layout");
  revalidatePath("/admin/organizations");
  revalidatePath(`/admin/organizations/${parsed.data.organizationId}`);
  revalidatePath("/admin/audit-log");
  revalidatePath(`/org/${parsed.data.organizationId}`, "layout");
  revalidatePath(`/org/${parsed.data.organizationId}/verification`);

  return {
    status: "success",
    message: "Organization verification revoked. Historical verification records were preserved.",
  };
}

export async function setOrganizationLifecycleAction(
  _previous: VerificationActionState,
  formData: FormData,
): Promise<VerificationActionState> {
  const auth = await authorizePlatformAdminAction();
  if (!auth.ok) {
    return { status: "error", message: auth.error.message };
  }

  const parsed = adminLifecycleSchema.safeParse({
    organizationId: text(formData, "organizationId"),
    lifecycleStatus: text(formData, "lifecycleStatus"),
    reason: text(formData, "reason"),
  });
  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? "Provide a valid reason.",
    };
  }

  const { error } = await auth.supabase.rpc("admin_set_organization_lifecycle", {
    p_organization_id: parsed.data.organizationId,
    p_lifecycle_status: parsed.data.lifecycleStatus,
    p_reason: parsed.data.reason,
  });

  if (error) {
    return { status: "error", message: administrationErrorMessage(error) };
  }

  revalidatePath("/admin", "layout");
  revalidatePath("/admin/organizations");
  revalidatePath(`/admin/organizations/${parsed.data.organizationId}`);
  revalidatePath("/admin/audit-log");
  revalidatePath(`/org/${parsed.data.organizationId}`, "layout");

  return {
    status: "success",
    message:
      parsed.data.lifecycleStatus === "suspended"
        ? "Organization suspended and audited."
        : "Organization reactivated and audited.",
  };
}

export async function reconcileOrganizationOnChainAction(
  _previous: VerificationActionState,
  formData: FormData,
): Promise<VerificationActionState> {
  const auth = await authorizePlatformAdminAction();
  if (!auth.ok) {
    return { status: "error", message: auth.error.message };
  }

  const organizationId = text(formData, "organizationId");
  const programId = text(formData, "programId");
  const organizationPda = text(formData, "organizationPda");
  const authorityWallet = text(formData, "authorityWallet");
  const txSignature = text(formData, "txSignature");
  const cluster = text(formData, "cluster") || "devnet";
  const onchainStatus = Number(text(formData, "onchainVerificationStatus"));
  const onchainIsActive = text(formData, "onchainIsActive") !== "false";

  if (!organizationId || !programId || !organizationPda || !authorityWallet || !txSignature) {
    return { status: "error", message: "All on-chain reconciliation fields are required." };
  }
  if (!Number.isInteger(onchainStatus) || onchainStatus < 0 || onchainStatus > 4) {
    return { status: "error", message: "Invalid on-chain verification status code." };
  }

  const { error } = await auth.supabase.rpc("reconcile_organization_onchain_state", {
    p_organization_id: organizationId,
    p_program_id: programId,
    p_organization_pda: organizationPda,
    p_authority_wallet: authorityWallet,
    p_onchain_verification_status: onchainStatus,
    p_onchain_is_active: onchainIsActive,
    p_tx_signature: txSignature,
    p_cluster: cluster,
  });

  if (error) {
    return { status: "error", message: administrationErrorMessage(error) };
  }

  revalidatePath("/admin", "layout");
  revalidatePath(`/admin/organizations/${organizationId}`);
  revalidatePath(`/org/${organizationId}`, "layout");
  revalidatePath(`/org/${organizationId}/settings`);

  return {
    status: "success",
    message: "On-chain organization verification state reconciled with platform records.",
  };
}
