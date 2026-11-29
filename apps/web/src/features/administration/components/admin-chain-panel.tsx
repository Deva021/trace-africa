"use client";

import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import { PublicKey, Transaction } from "@solana/web3.js";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FormAlert } from "@/features/auth/components/auth-field";
import { adminSyncOrganizationChainStateAction } from "@/features/administration/actions";
import { explorerUrl } from "@/lib/solana/config";
import {
  buildAdminReassignOrganizationAuthorityIx,
  buildSetOrganizationVerificationIx,
  fetchPlatformAdmin,
} from "@/lib/solana/program";
import {
  mapOffChainToOnChainVerificationStatus,
  mapOnChainToOffChainVerificationStatus,
  type OffChainVerificationStatus,
} from "@/lib/solana/wallet-authority";

export type AdminOnChainSync = {
  authority_wallet: string;
  onchain_verification_status: number;
  onchain_is_active: boolean;
  last_tx_signature: string;
  reconciled_at: string;
} | null;

type Props = {
  organizationId: string;
  verificationStatus: OffChainVerificationStatus;
  boundWallet: string | null;
  onChain: AdminOnChainSync;
  hasConflictOfInterest: boolean;
};

/**
 * Records the platform review decision on Solana. The admin's own wallet (which must be
 * PlatformConfig.admin) signs set_organization_verification; then the server reads the
 * account back from the chain. Nothing here trusts browser-supplied chain values.
 */
export function AdminChainPanel({ organizationId, verificationStatus, boundWallet, onChain, hasConflictOfInterest }: Props) {
  const router = useRouter();
  const { connection } = useConnection();
  const { publicKey, sendTransaction } = useWallet();
  const [platformAdmin, setPlatformAdmin] = useState<string | null | undefined>(undefined);
  const [step, setStep] = useState<"idle" | "awaiting-wallet" | "confirming" | "syncing">("idle");
  const [notice, setNotice] = useState<{ tone: "error" | "success"; text: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchPlatformAdmin(connection)
      .then((admin) => !cancelled && setPlatformAdmin(admin))
      .catch(() => !cancelled && setPlatformAdmin(null));
    return () => {
      cancelled = true;
    };
  }, [connection]);

  const connected = publicKey?.toBase58() ?? null;
  const isPlatformAdminWallet = Boolean(connected && platformAdmin && connected === platformAdmin);
  const target = mapOffChainToOnChainVerificationStatus(verificationStatus);
  const inSync = onChain?.onchain_verification_status === target;
  const busy = step !== "idle";

  async function sync() {
    setStep("syncing");
    const result = await adminSyncOrganizationChainStateAction({ organizationId });
    if (result.status === "synced") return { tone: "success" as const, text: "On-chain state synced." };
    if (result.status === "not_registered") {
      return { tone: "error" as const, text: "Not registered on Solana yet: the organization's Owner must register with its bound wallet." };
    }
    return { tone: "error" as const, text: result.message };
  }

  async function run(work: () => Promise<{ tone: "error" | "success"; text: string }>) {
    setNotice(null);
    try {
      setNotice(await work());
      router.refresh();
    } catch (error) {
      setNotice({
        tone: "error",
        text: error instanceof Error && /reject|cancel|denied/i.test(error.message)
          ? "Declined in the wallet. Nothing was recorded on chain."
          : "The wallet or network reported an error. Nothing was confirmed; try again.",
      });
    } finally {
      setStep("idle");
    }
  }

  const record = () =>
    run(async () => {
      if (!publicKey || !isPlatformAdminWallet) {
        return { tone: "error", text: "Connect the platform admin wallet first." };
      }
      setStep("awaiting-wallet");
      const ix = await buildSetOrganizationVerificationIx(connection, publicKey, organizationId, verificationStatus);
      const latest = await connection.getLatestBlockhash("confirmed");
      const signature = await sendTransaction(new Transaction().add(ix), connection);
      setStep("confirming");
      const confirmation = await connection.confirmTransaction({ signature, ...latest }, "confirmed");
      if (confirmation.value.err) return { tone: "error", text: "Solana rejected the transaction. Nothing was recorded." };
      return sync();
    });

  const reassignAuthority = () =>
    run(async () => {
      if (!publicKey || !isPlatformAdminWallet) {
        return { tone: "error", text: "Connect the platform admin wallet first." };
      }
      if (!boundWallet) {
        return { tone: "error", text: "No active bound signing wallet in TraceAfrica to reassign to." };
      }
      setStep("awaiting-wallet");
      const ix = await buildAdminReassignOrganizationAuthorityIx(
        connection,
        publicKey,
        organizationId,
        new PublicKey(boundWallet),
        null,
      );
      const latest = await connection.getLatestBlockhash("confirmed");
      const signature = await sendTransaction(new Transaction().add(ix), connection);
      setStep("confirming");
      const confirmation = await connection.confirmTransaction({ signature, ...latest }, "confirmed");
      if (confirmation.value.err) return { tone: "error", text: "Solana rejected the authority reassignment." };
      return sync();
    });

  const onChainLabel = onChain ? mapOnChainToOffChainVerificationStatus(onChain.onchain_verification_status) : null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>On-chain record (Solana devnet)</CardTitle>
        <CardDescription>
          Commercial eligibility is enforced by the program, so every review decision must also be recorded on chain,
          signed by the platform admin wallet.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <div className="flex flex-wrap gap-2">
          <Badge variant="neutral">TraceAfrica review: {verificationStatus}</Badge>
          <Badge variant={inSync ? "available" : "neutral"} dot>
            On chain: {onChain ? `${onChainLabel}${onChain.onchain_is_active ? "" : " (suspended)"}` : "not registered / not synced"}
          </Badge>
        </div>
        {onChain && boundWallet && onChain.authority_wallet !== boundWallet ? (
          <FormAlert tone="error">
            The on-chain authority ({onChain.authority_wallet}) is not the wallet bound in TraceAfrica. Do not verify until
            this is resolved.
          </FormAlert>
        ) : null}
        {onChain ? (
          <a href={explorerUrl("tx", onChain.last_tx_signature)} target="_blank" rel="noreferrer" className="text-[#0d6e52] hover:underline">
            Last transaction ↗
          </a>
        ) : null}
        <p className="text-xs text-[#546869]">
          Platform admin wallet:{" "}
          <span className="font-mono">{platformAdmin === undefined ? "loading…" : platformAdmin ?? "platform not initialized"}</span>
          {connected && platformAdmin && !isPlatformAdminWallet ? " — the connected wallet is not this wallet." : null}
        </p>
        {notice ? <FormAlert tone={notice.tone}>{notice.text}</FormAlert> : null}
        {busy ? (
          <p role="status" className="text-[#4a5d5e]">
            {step === "awaiting-wallet" ? "Approve in your wallet…" : step === "confirming" ? "Waiting for confirmation…" : "Syncing…"}
          </p>
        ) : null}
        <div className="flex flex-wrap items-center gap-3">
          <WalletMultiButton />
          <Button
            type="button"
            disabled={busy || hasConflictOfInterest || !onChain || !isPlatformAdminWallet || inSync}
            onClick={record}
          >
            Record &ldquo;{verificationStatus}&rdquo; on Solana
          </Button>
          {onChain && boundWallet && onChain.authority_wallet !== boundWallet ? (
            <Button
              type="button"
              variant="outline"
              disabled={busy || hasConflictOfInterest || !isPlatformAdminWallet}
              onClick={reassignAuthority}
            >
              Reassign on-chain authority to bound wallet
            </Button>
          ) : null}
          <Button type="button" variant="outline" disabled={busy} onClick={() => run(sync)}>
            Sync from chain
          </Button>
        </div>
        {hasConflictOfInterest ? (
          <p className="text-xs text-red-700">You belong to this organization, so you cannot record its decisions.</p>
        ) : null}
      </CardContent>
    </Card>
  );
}
