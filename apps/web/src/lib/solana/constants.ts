export {
  TRACEAFRICA_PROGRAM_ID,
  PLATFORM_CONFIG_SEED,
  ORGANIZATION_SEED,
} from "./pda";

export const SOLANA_DEVNET_RPC = "https://api.devnet.solana.com";

export enum OnChainVerificationStatus {
  SelfRegistered = 0,
  PendingReview = 1,
  Verified = 2,
  Rejected = 3,
  Revoked = 4,
}
