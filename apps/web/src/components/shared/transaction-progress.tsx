import { Badge, type BadgeVariant } from "@/components/ui/badge";
import { Stepper, type StepItem } from "@/components/ui/stepper";
import type { ChainOperationLifecycleState } from "@/lib/types/domain";

const STATE_META: Record<
  ChainOperationLifecycleState,
  {
    label: string;
    variant: BadgeVariant;
    guidance: string;
  }
> = {
  preparing: {
    label: "Preparing",
    variant: "pending",
    guidance: "Server is building deterministic accounts and commitment hash.",
  },
  awaiting_wallet: {
    label: "Awaiting Wallet",
    variant: "pending",
    guidance: "Review transaction terms carefully before signing in your wallet.",
  },
  submitted: {
    label: "Submitted",
    variant: "syncing",
    guidance: "Transaction sent to Solana Devnet RPC; waiting for finality.",
  },
  finalized: {
    label: "Finalized on Chain",
    variant: "syncing",
    guidance: "Solana finality reached; server reconciliation is starting.",
  },
  syncing: {
    label: "Syncing Database",
    variant: "syncing",
    guidance: "Chain succeeded — updating workspace records. Do not retry payment.",
  },
  confirmed: {
    label: "Confirmed & Synced",
    variant: "confirmed",
    guidance: "Authoritative on-chain state and database projection both match.",
  },
  failed: {
    label: "Failed",
    variant: "danger",
    guidance: "Transaction failed on-chain or validation rejected the operation.",
  },
  rejected: {
    label: "Wallet Refused",
    variant: "danger",
    guidance: "Signature request was declined in the wallet. No chain state changed.",
  },
  unresolved: {
    label: "Unresolved",
    variant: "syncing",
    guidance: "Finality status is pending reconciliation; inspect signature before retrying.",
  },
};

function buildSteps(state: ChainOperationLifecycleState): StepItem[] {
  const isError = state === "failed" || state === "rejected";
  const isSyncPhase = state === "finalized" || state === "syncing" || state === "unresolved";
  const isConfirmed = state === "confirmed";

  return [
    {
      id: "prepare",
      label: "Prepare",
      description: "Validate role & accounts",
      status: state === "preparing" ? "current" : "complete",
    },
    {
      id: "sign",
      label: "Wallet Sign",
      description: "Authorized org key",
      status:
        state === "preparing"
          ? "upcoming"
          : state === "awaiting_wallet"
            ? "current"
            : isError
              ? "error"
              : "complete",
    },
    {
      id: "finality",
      label: "Solana Finality",
      description: "Devnet confirmation",
      status:
        state === "preparing" || state === "awaiting_wallet"
          ? "upcoming"
          : state === "submitted"
            ? "syncing"
            : isError
              ? "error"
              : "complete",
    },
    {
      id: "sync",
      label: "DB Sync",
      description: "Reconcile read model",
      status: isConfirmed
        ? "complete"
        : isSyncPhase
          ? "syncing"
          : isError
            ? "error"
            : "upcoming",
    },
  ];
}

export interface TransactionProgressProps {
  state: ChainOperationLifecycleState;
  operationLabel: string;
  signature?: string;
}

/** Honest chain lifecycle display; never marks green confirmed before sync completes. */
export function TransactionProgress({
  state,
  operationLabel,
  signature,
}: TransactionProgressProps) {
  const meta = STATE_META[state];
  const steps = buildSteps(state);

  return (
    <div className="space-y-4 rounded-xl border border-[#DDD5C3] bg-[#FCFBF7] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-semibold tracking-[-0.01em] text-[#202725]">
            {operationLabel}
          </p>
          <p className="text-xs text-[#4F5A56]">{meta.guidance}</p>
        </div>
        <Badge variant={meta.variant} dot>
          {meta.label}
        </Badge>
      </div>
      <Stepper steps={steps} />
      {signature ? (
        <p className="break-all font-mono text-xs text-[#4F5A56] tabular-nums">
          Signature: {signature}
        </p>
      ) : null}
    </div>
  );
}
