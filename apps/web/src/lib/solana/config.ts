import { PublicKey, clusterApiUrl } from "@solana/web3.js";
import idl from "./idl/traceafrica.json";

/**
 * Single source of truth for the deployed program. The id comes from the IDL that
 * `anchor build` generates (synced by `npm run chain:sync-idl`); never hard-code it.
 */
export const SOLANA_CLUSTER = "devnet" as const;
export const PROGRAM_ID = new PublicKey(idl.address);

export function solanaRpcUrl(): string {
  return process.env.NEXT_PUBLIC_SOLANA_RPC_URL || clusterApiUrl(SOLANA_CLUSTER);
}

export function explorerUrl(kind: "address" | "tx", value: string): string {
  return `https://explorer.solana.com/${kind}/${value}?cluster=${SOLANA_CLUSTER}`;
}
