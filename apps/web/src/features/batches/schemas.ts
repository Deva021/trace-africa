import { z } from "zod";
import { isValidEd25519Signature, isValidSolanaAddress } from "@/lib/solana/wallet-authority";

export const prepareBatchChainSchema = z.object({
  organizationId: z.uuid({ error: "Invalid organization id." }),
  batchId: z.uuid({ error: "Invalid batch id." }),
  signerWallet: z
    .string()
    .trim()
    .refine(isValidSolanaAddress, { error: "Connect a valid Solana wallet address." }),
});

export const reconcileBatchChainSchema = z.object({
  operationId: z.uuid({ error: "Invalid chain operation id." }),
  organizationId: z.uuid({ error: "Invalid organization id." }),
  batchId: z.uuid({ error: "Invalid batch id." }),
  txSignature: z
    .string()
    .trim()
    .refine(isValidEd25519Signature, { error: "Invalid Solana transaction signature." })
    .optional(),
  outcome: z.enum(["submitted", "rejected", "failed"]).optional(),
});

export type PrepareBatchChainInput = z.output<typeof prepareBatchChainSchema>;
export type ReconcileBatchChainInput = z.output<typeof reconcileBatchChainSchema>;
