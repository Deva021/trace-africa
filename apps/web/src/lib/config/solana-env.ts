import { z } from "zod";
import { TRACEAFRICA_PROGRAM_ID } from "../solana/pda";

const solanaClusterSchema = z.enum(["devnet", "testnet", "mainnet-beta"]);

const solanaPublicEnvSchema = z.object({
  cluster: solanaClusterSchema.default("devnet"),
  programId: z
    .string()
    .trim()
    .regex(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/, "Must be a valid Solana base58 public key")
    .default(TRACEAFRICA_PROGRAM_ID),
});

export type SolanaPublicEnv = z.infer<typeof solanaPublicEnvSchema>;

/**
 * Public Solana configuration. Returns safe defaults (devnet + pinned program ID)
 * when custom environment variables are not provided.
 */
export function readSolanaPublicEnv(): SolanaPublicEnv {
  const parsed = solanaPublicEnvSchema.safeParse({
    cluster: process.env.NEXT_PUBLIC_SOLANA_CLUSTER || "devnet",
    programId:
      process.env.NEXT_PUBLIC_TRACEAFRICA_PROGRAM_ID || TRACEAFRICA_PROGRAM_ID,
  });
  if (parsed.success) {
    return parsed.data;
  }
  return {
    cluster: "devnet",
    programId: TRACEAFRICA_PROGRAM_ID,
  };
}
