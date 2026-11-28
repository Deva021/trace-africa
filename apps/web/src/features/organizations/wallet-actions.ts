"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { authorizeOrganizationAction } from "@/features/organizations/server/memberships";
import {
  isValidEd25519Signature,
  isValidSolanaAddress,
  verifyWalletOwnershipSignature,
} from "@/lib/solana/wallet-authority";
import { organizationErrorMessage } from "./errors";

export type WalletChallengeActionState = {
  status: "idle" | "error" | "success";
  message?: string;
  challenge?: {
    challengeId: string;
    walletAddress: string;
    cluster: string;
    challengeMessage: string;
    expiresAt: string;
  };
};

export type WalletActionState = {
  status: "idle" | "error" | "success";
  message?: string;
};

const createChallengeSchema = z.object({
  organizationId: z.uuid(),
  walletAddress: z
    .string()
    .trim()
    .refine(isValidSolanaAddress, "Enter a valid Solana wallet address."),
  cluster: z.enum(["devnet", "testnet", "mainnet-beta"]).default("devnet"),
});

const bindWalletSchema = z.object({
  organizationId: z.uuid(),
  challengeId: z.uuid(),
  walletAddress: z
    .string()
    .trim()
    .refine(isValidSolanaAddress, "Invalid Solana wallet address."),
  challengeMessage: z.string().min(32, "Challenge message is missing."),
  signature: z
    .string()
    .trim()
    .refine(isValidEd25519Signature, "Enter a valid Base58 Ed25519 signature."),
});

const revokeWalletSchema = z.object({
  organizationId: z.uuid(),
  walletId: z.uuid(),
});

function text(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

/**
 * Step 1 of T1.7 wallet binding: issues a single-use, time-limited ownership challenge
 * for the organization owner to sign with their Solana wallet.
 */
export async function createWalletChallengeAction(
  _previous: WalletChallengeActionState,
  formData: FormData
): Promise<WalletChallengeActionState> {
  const auth = await authorizeOrganizationAction(
    text(formData, "organizationId"),
    "organization.editIdentity"
  );
  if (!auth.ok) {
    return { status: "error", message: auth.error.message };
  }

  const parsed = createChallengeSchema.safeParse({
    organizationId: auth.organizationId,
    walletAddress: text(formData, "walletAddress"),
    cluster: text(formData, "cluster") || "devnet",
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? "Check the wallet address and try again.",
    };
  }

  const { data, error } = await auth.supabase.rpc("create_wallet_ownership_challenge", {
    p_organization_id: parsed.data.organizationId,
    p_wallet_address: parsed.data.walletAddress,
    p_cluster: parsed.data.cluster,
  });

  if (error || !data || data.length === 0) {
    return { status: "error", message: organizationErrorMessage(error) };
  }

  const challenge = data[0];
  return {
    status: "success",
    message: "Ownership challenge generated. Sign the message with your Solana wallet and submit the signature.",
    challenge: {
      challengeId: challenge.challenge_id,
      walletAddress: parsed.data.walletAddress,
      cluster: parsed.data.cluster,
      challengeMessage: challenge.message,
      expiresAt: challenge.expires_at,
    },
  };
}

/**
 * Step 2 of T1.7 wallet binding: cryptographically verifies the Ed25519 signature
 * on the server before calling `bind_organization_wallet`.
 */
export async function bindOrganizationWalletAction(
  _previous: WalletActionState,
  formData: FormData
): Promise<WalletActionState> {
  const auth = await authorizeOrganizationAction(
    text(formData, "organizationId"),
    "organization.editIdentity"
  );
  if (!auth.ok) {
    return { status: "error", message: auth.error.message };
  }

  const parsed = bindWalletSchema.safeParse({
    organizationId: auth.organizationId,
    challengeId: text(formData, "challengeId"),
    walletAddress: text(formData, "walletAddress"),
    challengeMessage: text(formData, "challengeMessage"),
    signature: text(formData, "signature"),
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? "Check your signature details and try again.",
    };
  }

  const verified = verifyWalletOwnershipSignature({
    walletAddress: parsed.data.walletAddress,
    message: parsed.data.challengeMessage,
    signatureBase58: parsed.data.signature,
  });

  if (!verified) {
    return {
      status: "error",
      message: "Signature verification failed. Ensure the message was signed by the specified wallet.",
    };
  }

  const { error } = await auth.supabase.rpc("bind_organization_wallet", {
    p_challenge_id: parsed.data.challengeId,
    p_signature: parsed.data.signature,
  });

  if (error) {
    return { status: "error", message: organizationErrorMessage(error) };
  }

  revalidatePath(`/org/${auth.organizationId}`, "layout");
  revalidatePath(`/org/${auth.organizationId}/settings`);
  return {
    status: "success",
    message: "Solana signing wallet verified and bound to this organization.",
  };
}

/**
 * Revokes an active bound Solana signing wallet for the organization.
 */
export async function revokeOrganizationWalletAction(
  _previous: WalletActionState,
  formData: FormData
): Promise<WalletActionState> {
  const auth = await authorizeOrganizationAction(
    text(formData, "organizationId"),
    "organization.editIdentity"
  );
  if (!auth.ok) {
    return { status: "error", message: auth.error.message };
  }

  const parsed = revokeWalletSchema.safeParse({
    organizationId: auth.organizationId,
    walletId: text(formData, "walletId"),
  });

  if (!parsed.success) {
    return { status: "error", message: "Wallet record was not found." };
  }

  const { error } = await auth.supabase.rpc("revoke_organization_wallet", {
    p_wallet_id: parsed.data.walletId,
  });

  if (error) {
    return { status: "error", message: organizationErrorMessage(error) };
  }

  revalidatePath(`/org/${auth.organizationId}`, "layout");
  revalidatePath(`/org/${auth.organizationId}/settings`);
  return {
    status: "success",
    message: "Organization signing wallet revoked.",
  };
}
