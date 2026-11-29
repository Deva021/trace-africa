"use client";

import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import { PublicKey, Transaction } from "@solana/web3.js";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { describeChainError } from "@/components/shared/use-chain-action";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FormAlert } from "@/features/auth/components/auth-field";
import { adminSyncOrganizationChainStateAction } from "@/features/administration/actions";
import { explorerUrl } from "@/lib/solana/config";
import {
  buildAdminReassignOrganizationAuthorityIx,
  buildSetOrganizationVerificationIx,
  fetchOnChainOrganization,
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
function short(address: string) {
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

export function AdminChainPanel({ organizationId, verificationStatus, boundWallet, onChain, hasConflictOfInterest }: Props) {
  const router = useRouter();
  const { connection } = useConnection();
  const { publicKey, sendTransaction } = useWallet();
  const [platformAdmin, setPlatformAdmin] = useState<string | null | undefined>(undefined);
  const [step, setStep] = useState<"idle" | "awaiting-wallet" | "confirming" | "syncing">("idle");
  const [notice, setNotice] = useState<{ tone: "error" | "success" | "info"; text: string } | null>(null);
  const autoSyncedOrgRef = useRef<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchPlatformAdmin(connection)
      .then((admin) => !cancelled && setPlatformAdmin(admin))
      .catch(() => !cancelled && setPlatformAdmin(null));
    if (!onChain && autoSyncedOrgRef.current !== organizationId) {
      fetchOnChainOrganization(connection, organizationId)
        .then(async (live) => {
          if (!live || cancelled) return;
          autoSyncedOrgRef.current = organizationId;
          const result = await adminSyncOrganizationChainStateAction({ organizationId });
          if (!cancelled && result.status === "synced") {
            setNotice({ tone: "success", text: "Detected registered Solana organization account and synced it." });
            router.refresh();
          }
        })
        .catch(() => null);
    }
    return () => {
      cancelled = true;
    };
  }, [connection, onChain, organizationId, router]);

  const connected = publicKey?.toBase58() ?? null;
  const isPlatformAdminWallet = Boolean(connected && platformAdmin && connected === platformAdmin);
  const target = mapOffChainToOnChainVerificationStatus(verificationStatus);
  const inSync = onChain?.onchain_verification_status === target;
  const busy = step !== "idle";

  async function sync(expectedSignature?: string) {
    setStep("syncing");
    const result = await adminSyncOrganizationChainStateAction({ organizationId, expectedSignature });
    if (result.status === "synced") return { tone: "success" as const, text: "On-chain state synced." };
    if (result.status === "not_registered") {
      return {
        tone: "info" as const,
        text: boundWallet
          ? `Not registered on Solana Devnet yet. Ask the organization's Owner to connect bound wallet ${short(boundWallet)} in Organization Profile and click "Register on Solana".`
          : "Not registered on Solana Devnet yet. The organization's Owner must bind a wallet and click \"Register on Solana\" in Organization Profile.",
      };
    }
    return { tone: "error" as const, text: result.message };
  }

  async function run(work: () => Promise<{ tone: "error" | "success" | "info"; text: string }>) {
    setNotice(null);
    try {
      setNotice(await work());
      router.refresh();
    } catch (error) {
      console.error("[admin-chain]", error);
      setNotice({ tone: "error", text: describeChainError(error) });
    } finally {
      setStep("idle");
    }
  }

  const record = () =>
    run(async () => {
      if (!publicKey || !isPlatformAdminWallet) {
        return { tone: "error", text: "Connect the platform admin wallet first." };
      }
      if (!boundWallet) {
        return { tone: "error", text: "This organization has no active bound wallet in TraceAfrica. Wait for the Owner to bind one before recording on chain." };
      }
      if (onChain && onChain.authority_wallet !== boundWallet) {
        return { tone: "error", text: "The on-chain authority differs from the bound wallet. Reassign authority before verifying." };
      }
      setStep("awaiting-wallet");
      const ix = await buildSetOrganizationVerificationIx(connection, publicKey, organizationId, verificationStatus);
      const latest = await connection.getLatestBlockhash("confirmed");
      const signature = await sendTransaction(new Transaction().add(ix), connection);
      setStep("confirming");
      const confirmation = await connection.confirmTransaction({ signature, ...latest }, "confirmed");
      if (confirmation.value.err) return { tone: "error", text: "Solana rejected the transaction. Nothing was recorded." };
      return sync(signature);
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
      return sync(signature);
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
        {!onChain ? (
          <FormAlert tone="info">
            <p className="font-semibold">Waiting for organization&apos;s Solana registration</p>
            <p className="mt-1 text-xs">
              {boundWallet ? (
                <>
                  Bound wallet <span className="font-mono">{boundWallet}</span> is saved in TraceAfrica, but its
                  organization account has not been registered on Solana Devnet yet. Ask the Owner to connect that
                  wallet in <strong>Organization Profile</strong> and click <strong>Register on Solana</strong>, or
                  click <strong>Sync from chain</strong> if they already registered.
                </>
              ) : (
                <>
                  This organization has not bound a Solana wallet yet. The Owner must bind a wallet and click{" "}
                  <strong>Register on Solana</strong> in <strong>Organization Profile</strong> before you can record{" "}
                  <code>{verificationStatus}</code> on Solana.
                </>
              )}
            </p>
          </FormAlert>
        ) : null}
        {onChain && !boundWallet ? (
          <FormAlert tone="info">
            The Solana account exists (authority <span className="font-mono">{onChain.authority_wallet}</span>), but no
            active bound wallet is currently saved in TraceAfrica.
          </FormAlert>
        ) : null}
        {onChain && boundWallet && onChain.authority_wallet !== boundWallet ? (
          <FormAlert tone="error">
            The on-chain authority ({onChain.authority_wallet}) is not the wallet bound in TraceAfrica. Do not verify until
            this is resolved.
          </FormAlert>
        ) : null}
        {onChain ? (
          <a href={explorerUrl("tx", onChain.last_tx_signature)} target="_blank" rel="noreferrer" className="text-[#143D32] hover:underline">
            Last transaction ↗
          </a>
        ) : null}
        <p className="text-xs text-[#4F5A56]">
          Platform admin wallet:{" "}
          <span className="font-mono">{platformAdmin === undefined ? "loading…" : platformAdmin ?? "platform not initialized"}</span>
          {connected && platformAdmin && !isPlatformAdminWallet ? " — the connected wallet is not this wallet." : null}
        </p>
        {notice ? <FormAlert tone={notice.tone}>{notice.text}</FormAlert> : null}
        {busy ? (
          <p role="status" className="text-[#4F5A56]">
            {step === "awaiting-wallet" ? "Approve in your wallet…" : step === "confirming" ? "Waiting for confirmation…" : "Syncing…"}
          </p>
        ) : null}
        <div className="flex flex-wrap items-center gap-3">
          <WalletMultiButton />
          <Button
            type="button"
            disabled={
              busy ||
              hasConflictOfInterest ||
              !onChain ||
              !boundWallet ||
              onChain.authority_wallet !== boundWallet ||
              !isPlatformAdminWallet ||
              inSync
            }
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
          <Button type="button" variant="outline" disabled={busy} onClick={() => run(() => sync())}>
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
