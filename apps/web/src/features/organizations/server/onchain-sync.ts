import "server-only";
import { Connection, PublicKey } from "@solana/web3.js";
import { PROGRAM_ID, SOLANA_CLUSTER, solanaRpcUrl } from "@/lib/solana/config";
import { fetchOnChainOrganization, type OnChainOrganization } from "@/lib/solana/program";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { checkProgramTransaction } from "@/lib/solana/server-sync";

export type OnChainSyncResult =
  | { status: "not_registered" }
  | { status: "synced"; onchain: OnChainOrganization; lastSignature: string }
  | { status: "error"; message: string };

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Reads the organization's account from the deployed program and records it in
 * organization_onchain_syncs. Values come only from the chain, never from the caller.
 * The caller (a Server Action) must already have authorized `actingUserId`.
 */
export async function syncOrganizationFromChain(
  organizationId: string,
  actingUserId: string,
  expectedSignature?: string,
): Promise<OnChainSyncResult> {
  const connection = new Connection(solanaRpcUrl(), "confirmed");
  const maxAttempts = expectedSignature ? 3 : 1;
  let onchain: OnChainOrganization | null = null;
  let lastSignature: string | undefined;

  try {
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      onchain = await fetchOnChainOrganization(connection, organizationId);
      if (onchain) {
        const sigs = await connection.getSignaturesForAddress(
          new PublicKey(onchain.address),
          { limit: 5 },
          "confirmed",
        );
        lastSignature = sigs.find((s) => !s.err)?.signature;
        if (!lastSignature && expectedSignature) {
          const verifiedTx = await checkProgramTransaction(connection, expectedSignature);
          if (verifiedTx === "succeeded") {
            lastSignature = expectedSignature;
          }
        }
        if (lastSignature) {
          break;
        }
      }
      if (attempt < maxAttempts) {
        await sleep(600);
      }
    }
    if (!onchain) {
      return { status: "not_registered" };
    }
  } catch {
    return { status: "error", message: "Solana devnet could not be reached. Try again in a moment." };
  }
  if (!lastSignature) {
    return { status: "error", message: "The organization account has no confirmed transactions yet. Try again shortly." };
  }

  const { error } = await createSupabaseAdminClient().rpc("record_organization_onchain_state", {
    p_organization_id: organizationId,
    p_cluster: SOLANA_CLUSTER,
    p_program_id: PROGRAM_ID.toBase58(),
    p_organization_pda: onchain.address,
    p_authority_wallet: onchain.authority,
    p_onchain_verification_status: onchain.verificationIndex,
    p_onchain_is_active: onchain.isActive,
    p_last_tx_signature: lastSignature,
    p_reconciled_by: actingUserId,
  });
  if (error) {
    return { status: "error", message: "The on-chain state was read but could not be saved. Try again." };
  }
  return { status: "synced", onchain, lastSignature };
}
