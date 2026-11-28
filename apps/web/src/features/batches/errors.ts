import type { AppErrorCode } from "@/lib/types/domain";

const SQL_ERROR_MAP: Readonly<Record<string, { code: AppErrorCode; message: string }>> = {
  "42501": {
    code: "FORBIDDEN",
    message: "You do not have permission to register batches for this organization.",
  },
  TA008: {
    code: "FORBIDDEN",
    message: "This organization is not active and cannot register batches on chain.",
  },
  TA021: {
    code: "UNAUTHORIZED_WALLET",
    message: "Connected wallet does not match the organization's active bound signing wallet.",
  },
  TA101: {
    code: "BATCH_NOT_AVAILABLE",
    message: "Finalized batch commitments and chain metadata are immutable.",
  },
  TA106: {
    code: "BATCH_NOT_AVAILABLE",
    message: "Only draft lots can be registered on Solana.",
  },
  TA113: {
    code: "CHAIN_SYNC_PENDING",
    message: "A Solana registration transaction is already awaiting reconciliation for this lot.",
  },
};

export const GENERIC_BATCH_CHAIN_ERROR =
  "Could not complete the batch chain operation. Check your connection and reconcile before retrying.";

export function mapBatchChainSqlError(
  error: { code?: string | null; message?: string | null } | null | undefined,
): { code: AppErrorCode; message: string } {
  if (error?.code && SQL_ERROR_MAP[error.code]) {
    return SQL_ERROR_MAP[error.code];
  }
  return { code: "INTERNAL_ERROR", message: GENERIC_BATCH_CHAIN_ERROR };
}
