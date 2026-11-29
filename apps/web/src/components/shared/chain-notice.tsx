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
          <a
            href={explorerUrl("tx", notice.signature)}
            target="_blank"
            rel="noreferrer"
            className="font-mono font-medium underline underline-offset-2"
          >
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
    <div className="flex flex-wrap items-center gap-3 rounded-lg border border-[#EAE4D5] bg-[#F7F3E9]/60 p-3">
      <WalletMultiButton />
      {!boundWallet ? (
        <span className="text-xs font-medium text-[#B91C1C]">
          No Devnet signing wallet is bound to this organization (Organization Profile → wallet).
        </span>
      ) : connectedWallet && connectedWallet !== boundWallet ? (
        <span className="text-xs font-medium text-[#B91C1C]">
          Connected wallet <span className="font-mono">{connectedWallet.slice(0, 4)}…{connectedWallet.slice(-4)}</span> is not this
          organization&apos;s bound authority (<span className="font-mono">{boundWallet.slice(0, 4)}…{boundWallet.slice(-4)}</span>). The program will reject it.
        </span>
      ) : connectedWallet ? (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#143D32]">
          <span aria-hidden="true" className="h-1.5 w-1.5 rounded-[1px] bg-[#143D32]" />
          Bound authority wallet connected.
        </span>
      ) : (
        <span className="text-xs text-[#4F5A56]">
          Connect bound authority wallet (<span className="font-mono">{boundWallet.slice(0, 4)}…{boundWallet.slice(-4)}</span>) to sign.
        </span>
      )}
    </div>
  );
}
