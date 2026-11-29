import { Badge, type BadgeVariant } from "@/components/ui/badge";
import type { WalletConnectionSummary } from "@/lib/types/domain";

function formatAddress(address: string): string {
  if (address.length <= 12) return address;
  return `${address.slice(0, 4)}...${address.slice(-4)}`;
}

const WALLET_STATE_META: Record<
  WalletConnectionSummary["state"],
  { label: string; variant: BadgeVariant }
> = {
  unlinked: { label: "Signer wallet not linked", variant: "neutral" },
  connected: { label: "Authorized signer ready", variant: "available" },
  unauthorized_mismatch: {
    label: "Wallet does not match org signer",
    variant: "danger",
  },
};

export interface WalletStatusProps {
  wallet: WalletConnectionSummary;
}

/** Shows designated Solana signing wallet state separately from web session auth. */
export function WalletStatus({ wallet }: WalletStatusProps) {
  const meta = WALLET_STATE_META[wallet.state];
  return (
    <div className="inline-flex items-center gap-2 rounded-md border border-[#DDD5C3] bg-[#FCFBF7] px-2.5 py-1 text-xs">
      <Badge variant={meta.variant} dot>
        {meta.label}
      </Badge>
      {wallet.publicKey ? (
        <span className="font-mono text-[#202725] tabular-nums">
          {formatAddress(wallet.publicKey)}
        </span>
      ) : null}
    </div>
  );
}
