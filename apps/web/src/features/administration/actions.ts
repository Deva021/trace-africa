"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { authorizeOrganizationAction } from "@/features/organizations/server/memberships";
import { syncOrganizationFromChain, type OnChainSyncResult } from "@/features/organizations/server/onchain-sync";
import { isValidEd25519Signature } from "@/lib/solana/wallet-authority";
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

function rpcErrorState(
  rpcName: string,
  error: { code?: string | null; message?: string | null },
  fallback?: string,
): VerificationActionState {
  console.error(`[administration] ${rpcName} failed`, {
    code: error.code ?? null,
    message: error.message ?? null,
  });
  return {
    status: "error",
    message: administrationErrorMessage(error, fallback),
  };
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
    return rpcErrorState(
      "submit_organization_verification",
      error,
      "Unable to submit the verification request. Check your documents and try again.",
    );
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
    return rpcErrorState(
      "withdraw_organization_verification",
      error,
      "Unable to withdraw the verification request. Refresh the page and try again.",
    );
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
    return rpcErrorState("admin_review_organization_verification", error);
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
    return rpcErrorState("admin_revoke_organization_verification", error);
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
    return rpcErrorState("admin_set_organization_lifecycle", error);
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

/**
 * Platform admin: re-read an organization's account from Solana and record it. The
 * values come from the chain (see syncOrganizationFromChain), never from the browser.
 * Called after the admin's wallet has signed set_organization_verification.
 */
export async function adminSyncOrganizationChainStateAction(input: {
  organizationId: string;
  expectedSignature?: string;
}): Promise<OnChainSyncResult> {
  const auth = await authorizePlatformAdminAction();
  if (!auth.ok) {
    return { status: "error", message: auth.error.message };
  }
  const parsed = z.uuid().safeParse(input?.organizationId);
  if (!parsed.success) {
    return { status: "error", message: "Organization not found." };
  }
  const sig =
    typeof input?.expectedSignature === "string" && isValidEd25519Signature(input.expectedSignature)
      ? input.expectedSignature
      : undefined;
  const result = await syncOrganizationFromChain(parsed.data, auth.user.id, sig);
  if (result.status === "synced") {
    revalidatePath("/admin", "layout");
    revalidatePath("/admin/organizations");
    revalidatePath(`/admin/organizations/${parsed.data}`);
    revalidatePath(`/org/${parsed.data}`, "layout");
    revalidatePath(`/org/${parsed.data}/settings`);
    revalidatePath(`/org/${parsed.data}/verification`);
  }
  return result;
}
