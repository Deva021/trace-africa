"use client";

import { utils } from "@anchor-lang/core";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import { Transaction } from "@solana/web3.js";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FormAlert } from "@/features/auth/components/auth-field";
import {
  bindWalletAction,
  requestWalletChallengeAction,
  revokeWalletAction,
  syncOrganizationChainStateAction,
} from "@/features/organizations/wallet-actions";
import { explorerUrl } from "@/lib/solana/config";
import { buildRegisterOrganizationIx } from "@/lib/solana/program";

export type BoundWalletSummary = { id: string; walletAddress: string; cluster: string };

export type OnChainSummary = {
  authority: string;
  verificationLabel: string;
  isActive: boolean;
  lastSignature: string;
  reconciledAt: string;
  authorityMatches: boolean;
  statusMatches: boolean;
};

type Props = {
  organizationId: string;
  organizationPda: string;
  activeWallet: BoundWalletSummary | null;
  onChain: OnChainSummary | null;
};

type Step = "idle" | "challenge" | "signing" | "binding" | "awaiting-wallet" | "confirming" | "syncing" | "revoking";

const STEP_LABEL: Record<Step, string> = {
  idle: "",
  challenge: "Requesting a one-time challenge…",
  signing: "Approve the signature request in your wallet…",
  binding: "Verifying the signature…",
  "awaiting-wallet": "Approve the transaction in your wallet…",
  confirming: "Submitted. Waiting for Solana confirmation…",
  syncing: "Reading the organization account from Solana…",
  revoking: "Revoking…",
};

function short(address: string) {
  return `${address.slice(0, 4)}…${address.slice(-4)}`;
}

export function WalletBindingPanel({ organizationId, organizationPda, activeWallet, onChain }: Props) {
  const router = useRouter();
  const { connection } = useConnection();
  const { publicKey, signMessage, sendTransaction } = useWallet();
  const [step, setStep] = useState<Step>("idle");
  const [notice, setNotice] = useState<{ tone: "error" | "success"; text: string } | null>(null);

  const connected = publicKey?.toBase58() ?? null;
  const connectedIsBound = Boolean(activeWallet && connected === activeWallet.walletAddress);
  const busy = step !== "idle";

  async function run(work: () => Promise<{ tone: "error" | "success"; text: string }>) {
    setNotice(null);
    try {
      setNotice(await work());
      router.refresh();
    } catch (error) {
      console.error("[wallet-binding]", error);
      const detail = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
      const text = error instanceof Error && /reject|cancel|denied/i.test(error.message)
        ? "The request was declined in the wallet. Nothing was changed."
        : `The wallet or network reported an error. Nothing was confirmed; try again. (${detail})`;
      setNotice({ tone: "error", text });
    } finally {
      setStep("idle");
    }
  }

  const bind = () =>
    run(async () => {
      if (!publicKey || !signMessage) {
        return { tone: "error", text: "Connect a wallet that supports message signing (for example Phantom)." };
      }
      setStep("challenge");
      const challenge = await requestWalletChallengeAction({ organizationId, walletAddress: publicKey.toBase58() });
      if (!challenge.ok) return { tone: "error", text: challenge.message };
      setStep("signing");
      const signature = await signMessage(new TextEncoder().encode(challenge.message));
      setStep("binding");
      const result = await bindWalletAction({
        organizationId,
        challengeId: challenge.challengeId,
        signature: utils.bytes.bs58.encode(signature),
      });
      return { tone: result.ok ? "success" : "error", text: result.message };
    });

  const sync = async () => {
    setStep("syncing");
    const result = await syncOrganizationChainStateAction({ organizationId });
    if (result.status === "synced") return { tone: "success" as const, text: "On-chain state synced." };
    if (result.status === "not_registered") return { tone: "error" as const, text: "This organization is not registered on Solana yet." };
    return { tone: "error" as const, text: result.message };
  };

  const register = () =>
    run(async () => {
      if (!publicKey || !connectedIsBound) {
        return { tone: "error", text: "Connect the organization's bound signing wallet first." };
      }
      setStep("awaiting-wallet");
      const instruction = await buildRegisterOrganizationIx(connection, publicKey, organizationId);
      const latest = await connection.getLatestBlockhash("confirmed");
      const signature = await sendTransaction(new Transaction().add(instruction), connection);
      setStep("confirming");
      const confirmation = await connection.confirmTransaction({ signature, ...latest }, "confirmed");
      if (confirmation.value.err) {
        return { tone: "error", text: "Solana rejected the registration. Nothing was recorded." };
      }
      return sync();
    });

  const revoke = (walletId: string) =>
    run(async () => {
      setStep("revoking");
      const result = await revokeWalletAction({ organizationId, walletId });
      return { tone: result.ok ? "success" : "error", text: result.message };
    });

  return (
    <div className="space-y-5">
      <div className="rounded-lg border border-[#dce4e0] bg-[#f8faf9] p-4 text-sm">
        <p className="text-xs font-semibold uppercase tracking-wider text-[#546869]">Organization account (PDA)</p>
        <a href={explorerUrl("address", organizationPda)} target="_blank" rel="noreferrer" className="mt-1 block break-all font-mono text-xs text-[#0d6e52] hover:underline">
          {organizationPda}
        </a>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#dce4e0] pt-3">
          <div className="min-w-0">
            <p className="text-xs text-[#546869]">Bound signing wallet (proven by signature)</p>
            <p className="break-all font-mono text-xs font-semibold text-[#102325]">{activeWallet?.walletAddress ?? "None"}</p>
          </div>
          {activeWallet ? (
            <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => revoke(activeWallet.id)}>
              Revoke wallet
            </Button>
          ) : null}
        </div>

        <div className="mt-4 border-t border-[#dce4e0] pt-3">
          <p className="text-xs text-[#546869]">On Solana (devnet)</p>
          {onChain ? (
            <div className="mt-1 space-y-1 text-xs">
              <div className="flex flex-wrap gap-2">
                <Badge variant={onChain.isActive ? "available" : "neutral"} dot>
                  {onChain.isActive ? "Registered" : "Suspended on chain"}
                </Badge>
                <Badge variant={onChain.statusMatches ? "available" : "neutral"} dot>
                  {onChain.verificationLabel}
                </Badge>
              </div>
              <p className="font-mono text-[#102325]">Authority: {short(onChain.authority)}</p>
              {!activeWallet ? (
                <p className="text-amber-800">
                  No wallet is bound in TraceAfrica, but {short(onChain.authority)} is still the on-chain authority until a new wallet is bound and reassigned by a platform admin.
                </p>
              ) : !onChain.authorityMatches ? (
                <p className="text-red-700">The on-chain authority differs from the bound wallet. A platform admin must reassign it.</p>
              ) : null}
              {!onChain.statusMatches ? (
                <p className="text-amber-800">On-chain verification differs from TraceAfrica&apos;s review. The platform admin records decisions on chain.</p>
              ) : null}
              <a href={explorerUrl("tx", onChain.lastSignature)} target="_blank" rel="noreferrer" className="text-[#0d6e52] hover:underline">
                Last transaction ↗
              </a>
            </div>
          ) : (
            <p className="mt-1 text-xs text-[#102325]">Not registered (or not synced yet).</p>
          )}
        </div>
      </div>

      {notice ? <FormAlert tone={notice.tone}>{notice.text}</FormAlert> : null}
      {busy ? <p role="status" className="text-sm text-[#4a5d5e]">{STEP_LABEL[step]}</p> : null}

      <div className="flex flex-wrap items-center gap-3">
        <WalletMultiButton />
        {connected && !connectedIsBound ? (
          <Button type="button" disabled={busy} onClick={bind}>
            {activeWallet ? `Replace with ${short(connected)}` : `Bind ${short(connected)}`}
          </Button>
        ) : null}
        {connectedIsBound && !onChain ? (
          <Button type="button" disabled={busy} onClick={register}>
            Register on Solana
          </Button>
        ) : null}
        <Button type="button" variant="outline" disabled={busy} onClick={() => run(sync)}>
          Sync from chain
        </Button>
      </div>
      <p className="text-xs text-[#546869]">
        Use Phantom on <strong>Devnet</strong>. Binding signs a one-time text message (free). Registering sends a devnet
        transaction paid by the bound wallet (get test SOL at faucet.solana.com).
      </p>
    </div>
  );
}
