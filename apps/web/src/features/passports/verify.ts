/**
 * Pure commitment verdict for public passports (T3.5). A lot is "verified" only when the
 * record hash recomputed from the published database fields equals BOTH the stored
 * commitment and the BatchAccount hash read from Solana, and quantity/unit/parents agree.
 */
export type CommitmentVerdict = "verified" | "mismatch" | "not_on_chain" | "unavailable";

export function commitmentVerdict(input: {
  recomputedHashHex: string;
  storedHashHex: string | null;
  quantityScaled: bigint;
  unit: string;
  parentBatchIds: readonly [string, string] | null;
  onchain:
    | { recordHashHex: string; quantityScaled: bigint; unit: string; parentBatchIds: readonly [string, string] | null }
    | null
    | undefined;
}): CommitmentVerdict {
  if (input.onchain === undefined) return "unavailable";
  if (input.onchain === null) return "not_on_chain";
  const parentsMatch =
    (input.parentBatchIds === null && input.onchain.parentBatchIds === null) ||
    (input.parentBatchIds !== null &&
      input.onchain.parentBatchIds !== null &&
      input.parentBatchIds[0] === input.onchain.parentBatchIds[0] &&
      input.parentBatchIds[1] === input.onchain.parentBatchIds[1]);
  const ok =
    input.recomputedHashHex === input.onchain.recordHashHex &&
    input.storedHashHex === input.onchain.recordHashHex &&
    input.quantityScaled === input.onchain.quantityScaled &&
    input.unit === input.onchain.unit &&
    parentsMatch;
  return ok ? "verified" : "mismatch";
}
