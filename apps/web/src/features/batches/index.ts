export const FEATURE_ID = "batches" as const;
export type {
  BatchLifecycleStatus,
  ChainOperationLifecycleState,
  PassportVisibility,
} from "@/lib/types/domain";
export {
  buildCanonicalBatchPayload,
  CANONICAL_BATCH_SCHEMA,
  canonicalizeJsonValue,
  computeCanonicalBatchCommitment,
  encodeUnitBytes,
  hexToBytes32,
  normalizeSha256Hex,
  scaleQuantityToU64,
} from "./canonical-hash";
export { prepareBatchChainSchema, reconcileBatchChainSchema } from "./schemas";
export { GENERIC_BATCH_CHAIN_ERROR, mapBatchChainSqlError } from "./errors";
