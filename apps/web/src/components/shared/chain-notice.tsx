"use client";

import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import { FormAlert } from "@/features/auth/components/auth-field";
import { explorerUrl } from "@/lib/solana/config";
import type { ChainNotice } from "./use-chain-action";

export function ChainNoticeView({ notice }: { notice: ChainNotice | null }) {
  if (!notice) return null;
  return (
    <FormAlert tone={notice.tone}>
      {notice.text}
      {notice.signature ? (
        <>
          {" "}
          <a href={explorerUrl("tx", notice.signature)} target="_blank" rel="noreferrer" className="font-mono underline">
            View transaction ↗
          </a>
        </>
      ) : null}
    </FormAlert>
  );
}

/** Wallet button + a clear warning when the connected wallet is not the bound authority. */
export function WalletGate({ boundWallet, connectedWallet }: { boundWallet: string | null; connectedWallet: string | null }) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <WalletMultiButton />
      {!boundWallet ? (
        <span className="text-xs text-[#9a3b2e]">No Devnet signing wallet is bound to this organization (Organization Profile → wallet).</span>
      ) : connectedWallet && connectedWallet !== boundWallet ? (
        <span className="text-xs text-[#9a3b2e]">
          Connected wallet {connectedWallet.slice(0, 4)}…{connectedWallet.slice(-4)} is not this organization&apos;s bound authority (
          {boundWallet.slice(0, 4)}…{boundWallet.slice(-4)}). The program will reject it.
        </span>
      ) : connectedWallet ? (
        <span className="text-xs text-[#0d6e52]">Bound authority wallet connected.</span>
      ) : null}
    </div>
  );
}
