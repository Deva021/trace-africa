"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { authorizeOrganizationAction } from "@/features/organizations/server/memberships";
import { isValidEd25519Signature, isValidSolanaAddress, verifyWalletOwnershipSignature } from "@/lib/solana/wallet-authority";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { organizationErrorMessage } from "./errors";
import { syncOrganizationFromChain, type OnChainSyncResult } from "./server/onchain-sync";

export type WalletActionResult = { ok: true; message: string } | { ok: false; message: string };
export type WalletChallengeResult =
  | { ok: true; challengeId: string; message: string; expiresAt: string }
  | { ok: false; message: string };

const challengeInput = z.object({
  organizationId: z.uuid(),
  walletAddress: z.string().trim().refine(isValidSolanaAddress, "Connect a valid Solana wallet."),
});

const bindInput = z.object({
  organizationId: z.uuid(),
  challengeId: z.uuid(),
  signature: z.string().trim().refine(isValidEd25519Signature, "The wallet returned an invalid signature."),
});

function refresh(organizationId: string) {
  revalidatePath(`/org/${organizationId}`, "layout");
  revalidatePath(`/org/${organizationId}/settings`);
  revalidatePath(`/org/${organizationId}/verification`);
  revalidatePath(`/admin/organizations/${organizationId}`);
  revalidatePath("/admin/organizations");
}

/** Step 1: an Owner requests a one-time challenge for the wallet they have connected. */
export async function requestWalletChallengeAction(input: { organizationId: string; walletAddress: string }): Promise<WalletChallengeResult> {
  const auth = await authorizeOrganizationAction(input?.organizationId, "organization.editIdentity");
  if (!auth.ok) return { ok: false, message: auth.error.message };
  const parsed = challengeInput.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid wallet." };

  const { data, error } = await auth.supabase.rpc("create_wallet_ownership_challenge", {
    p_organization_id: auth.organizationId,
    p_wallet_address: parsed.data.walletAddress,
    p_cluster: "devnet",
  });
  const challenge = data?.[0];
  if (error || !challenge) return { ok: false, message: organizationErrorMessage(error) };
  return { ok: true, challengeId: challenge.challenge_id, message: challenge.message, expiresAt: challenge.expires_at };
}

/**
 * Step 2: verify the wallet's Ed25519 signature against the challenge AS STORED IN THE
 * DATABASE (never against wallet/message values sent by the browser), then bind.
 */
export async function bindWalletAction(input: { organizationId: string; challengeId: string; signature: string }): Promise<WalletActionResult> {
  const auth = await authorizeOrganizationAction(input?.organizationId, "organization.editIdentity");
  if (!auth.ok) return { ok: false, message: auth.error.message };
  const parsed = bindInput.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid signature." };

  const { data: challenge, error: readError } = await auth.supabase
    .from("organization_wallet_challenges")
    .select("organization_id, wallet_address, message, requested_by, expires_at, used_at")
    .eq("id", parsed.data.challengeId)
    .maybeSingle();
  if (readError) return { ok: false, message: organizationErrorMessage(readError) };
  if (!challenge || challenge.organization_id !== auth.organizationId || challenge.requested_by !== auth.user.id || challenge.used_at) {
    return { ok: false, message: organizationErrorMessage({ code: "TA019" }) };
  }
  if (new Date(challenge.expires_at).getTime() <= Date.now()) {
    return { ok: false, message: organizationErrorMessage({ code: "TA020" }) };
  }

  const verified = verifyWalletOwnershipSignature({
    walletAddress: challenge.wallet_address,
    message: challenge.message,
    signatureBase58: parsed.data.signature,
  });
  if (!verified) {
    return { ok: false, message: "The signature was not made by the wallet in this challenge. Sign with that wallet and try again." };
  }

  const { error } = await createSupabaseAdminClient().rpc("bind_organization_wallet", {
    p_challenge_id: parsed.data.challengeId,
    p_signature: parsed.data.signature,
    p_acting_user_id: auth.user.id,
  });
  if (error) return { ok: false, message: organizationErrorMessage(error) };

  refresh(auth.organizationId);
  return { ok: true, message: "Wallet ownership verified. This wallet is now the organization's signing wallet." };
}

/** Owner revokes the active signing wallet (Supabase binding only; on chain stays until reassigned). */
export async function revokeWalletAction(input: { organizationId: string; walletId: string }): Promise<WalletActionResult> {
  const auth = await authorizeOrganizationAction(input?.organizationId, "organization.editIdentity");
  if (!auth.ok) return { ok: false, message: auth.error.message };
  if (!z.uuid().safeParse(input.walletId).success) return { ok: false, message: "Wallet record was not found." };

  const { error } = await auth.supabase.rpc("revoke_organization_wallet", { p_wallet_id: input.walletId });
  if (error) return { ok: false, message: organizationErrorMessage(error) };
  refresh(auth.organizationId);
  return {
    ok: true,
    message:
      "Signing wallet revoked in TraceAfrica. Note: the on-chain OrganizationAccount authority remains active on Solana until a platform administrator reassigns it to a newly bound wallet.",
  };
}

/** Any member: re-read the organization's account from Solana and record it. */
export async function syncOrganizationChainStateAction(input: {
  organizationId: string;
  expectedSignature?: string;
}): Promise<OnChainSyncResult> {
  const auth = await authorizeOrganizationAction(input?.organizationId, "organization.read");
  if (!auth.ok) return { status: "error", message: auth.error.message };
  const sig =
    typeof input?.expectedSignature === "string" && isValidEd25519Signature(input.expectedSignature)
      ? input.expectedSignature
      : undefined;
  const result = await syncOrganizationFromChain(auth.organizationId, auth.user.id, sig);
  if (result.status === "synced") refresh(auth.organizationId);
  return result;
}
