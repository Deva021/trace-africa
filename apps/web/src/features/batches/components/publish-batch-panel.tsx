"use client";

import * as React from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import { Transaction } from "@solana/web3.js";
import { useRouter } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { TransactionProgress } from "@/components/shared/transaction-progress";
import { FormAlert } from "@/features/auth/components/auth-field";
import {
  encodeUnitBytes,
  hexToBytes32,
} from "@/features/batches/canonical-hash";
import { explorerUrl } from "@/lib/solana/config";
import { buildRegisterBatchIx, fetchOnChainBatch, type OnChainBatch } from "@/lib/solana/program";
import type { BatchLifecycleStatus, ChainOperationLifecycleState } from "@/lib/types/domain";
import { formatQuantity } from "@/features/commodities/schemas";

export interface ChainOperationSummary {
  id: string;
  status: string;
  signer_wallet: string;
  record_hash: string;
  tx_signature: string | null;
  error_code: string | null;
  error_message: string | null;
  prepared_at: string;
}

export interface PublishBatchPanelProps {
  organizationId: string;
  batchId: string;
  batchName: string;
  batchReference: string;
  quantityText: string;
  quantityUnit: string;
  quantityScaled: string;
  lifecycleStatus: BatchLifecycleStatus;
  canPublish: boolean;
  boundWalletAddress: string | null;
  computedRecordHashHex: string;
  storedRecordHashHex: string | null;
  storedHashMatchesCanonical: boolean | null;
  derivedBatchPda: string;
  derivedOrgPda: string;
  chainTxSignature: string | null;
  chainRegisteredAt: string | null;
  operations: readonly ChainOperationSummary[];
}

function short(value: string): string {
  return value.length <= 14 ? value : `${value.slice(0, 6)}…${value.slice(-6)}`;
}

export function PublishBatchPanel(props: PublishBatchPanelProps) {
  const router = useRouter();
  const { connection } = useConnection();
  const { publicKey, sendTransaction } = useWallet();

  const [reviewOpen, setReviewOpen] = React.useState(false);
  const [txState, setTxState] = React.useState<ChainOperationLifecycleState | null>(null);
  const [activeSignature, setActiveSignature] = React.useState<string | undefined>(undefined);
  const [notice, setNotice] = React.useState<{ tone: "error" | "success" | "info"; text: string } | null>(null);
  const [liveOnChain, setLiveOnChain] = React.useState<OnChainBatch | null | undefined>(undefined);

  const connectedAddress = publicKey?.toBase58() ?? null;
  const isBoundWalletConnected = Boolean(
    props.boundWalletAddress && connectedAddress === props.boundWalletAddress,
  );
  const pendingOperation = props.operations.find(
    (op) => op.status === "submitted" || op.status === "finalized" || op.status === "unresolved",
  );
  const busy =
    txState === "preparing" ||
    txState === "awaiting_wallet" ||
    txState === "submitted" ||
    txState === "finalized" ||
    txState === "syncing";

  React.useEffect(() => {
    let cancelled = false;
    fetchOnChainBatch(connection, props.batchId)
      .then((batch) => {
        if (!cancelled) setLiveOnChain(batch);
      })
      .catch(() => {
        if (!cancelled) setLiveOnChain(null);
      });
    return () => {
      cancelled = true;
    };
  }, [connection, props.batchId, props.lifecycleStatus]);

  async function reconcileOperation(payload: {
    operationId: string;
    txSignature?: string;
    outcome?: "submitted" | "rejected" | "failed";
  }) {
    const response = await fetch("/api/chain/reconcile", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        operationId: payload.operationId,
        organizationId: props.organizationId,
        batchId: props.batchId,
        txSignature: payload.txSignature,
        outcome: payload.outcome,
      }),
    });
    const data = await response.json();
    if (data.ok) {
      setTxState("confirmed");
      setActiveSignature(data.txSignature);
      setNotice({
        tone: "success",
        text: "Batch committed on Solana Devnet and verified against the canonical SHA-256 hash. Draft fields are now locked.",
      });
      router.refresh();
      return;
    }

    if (data.status === "syncing") {
      setTxState("syncing");
      setNotice({ tone: "info", text: data.message });
    } else if (data.status === "rejected") {
      setTxState("rejected");
      setNotice({ tone: "error", text: data.message });
    } else {
      setTxState("failed");
      setNotice({ tone: "error", text: data.message ?? "Batch registration failed." });
    }
    router.refresh();
  }

  async function handleConfirmPublish() {
    if (!publicKey || !isBoundWalletConnected) {
      setNotice({
        tone: "error",
        text: "Connect the organization's bound Solana signing wallet before publishing.",
      });
      setReviewOpen(false);
      return;
    }

    setReviewOpen(false);
    setNotice(null);
    setActiveSignature(undefined);
    setTxState("preparing");

    let operationId: string;
    let quantityScaled: bigint;
    let recordHashHex: string;
    let unitCode: string;

    try {
      const prepareRes = await fetch("/api/chain/prepare", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          organizationId: props.organizationId,
          batchId: props.batchId,
          signerWallet: publicKey.toBase58(),
        }),
      });
      const prepareData = await prepareRes.json();
      if (!prepareRes.ok || !prepareData.ok) {
        setTxState("failed");
        setNotice({
          tone: "error",
          text: prepareData.message ?? "Could not prepare batch registration.",
        });
        return;
      }
      operationId = prepareData.operationId;
      quantityScaled = BigInt(prepareData.quantityScaled);
      recordHashHex = prepareData.recordHashHex;
      unitCode = prepareData.unitCode;
    } catch {
      setTxState("failed");
      setNotice({
        tone: "error",
        text: "Network error while preparing batch registration. Nothing was sent to Solana.",
      });
      return;
    }

    let signature: string | undefined;
    try {
      setTxState("awaiting_wallet");
      const ix = await buildRegisterBatchIx(
        connection,
        publicKey,
        props.organizationId,
        props.batchId,
        quantityScaled,
        encodeUnitBytes(unitCode),
        hexToBytes32(recordHashHex),
      );
      const latest = await connection.getLatestBlockhash("confirmed");
      signature = await sendTransaction(new Transaction().add(ix), connection);
      setActiveSignature(signature);
      setTxState("submitted");

      const confirmation = await connection.confirmTransaction(
        { signature, ...latest },
        "confirmed",
      );
      if (confirmation.value.err) {
        await reconcileOperation({ operationId, txSignature: signature, outcome: "failed" });
        return;
      }

      setTxState("finalized");
      setTxState("syncing");
      await reconcileOperation({ operationId, txSignature: signature, outcome: "submitted" });
    } catch (error) {
      if (signature) {
        await reconcileOperation({
          operationId,
          txSignature: signature,
          outcome: "submitted",
        });
        return;
      }
      const rejectedInWallet =
        error instanceof Error && /reject|cancel|denied/i.test(error.message);
      await reconcileOperation({
        operationId,
        outcome: rejectedInWallet ? "rejected" : "failed",
      });
    }
  }

  const onChainHashMatches =
    liveOnChain === undefined || liveOnChain === null
      ? null
      : liveOnChain.recordHashHex === props.computedRecordHashHex;

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle>Canonical Record Hash &amp; Solana Registration</CardTitle>
            <CardDescription>
              Deterministic SHA-256 commitment over lot fields, declared sources, and evidence digests.
            </CardDescription>
          </div>
          {props.lifecycleStatus === "draft" ? (
            <Badge variant="draft" dot>
              Draft · off-chain
            </Badge>
          ) : props.storedHashMatchesCanonical === false || onChainHashMatches === false ? (
            <Badge variant="danger" dot>
              Commitment mismatch
            </Badge>
          ) : (
            <Badge variant="confirmed" dot>
              On-chain hash verified
            </Badge>
          )}
        </div>
      </CardHeader>

      <CardContent className="space-y-5">
        {props.storedHashMatchesCanonical === false || onChainHashMatches === false ? (
          <FormAlert tone="error">
            <strong>Commitment mismatch detected:</strong> The stored or on-chain record hash does not match the
            independently recomputed canonical record SHA-256.
          </FormAlert>
        ) : null}

        <dl className="grid grid-cols-1 gap-x-4 gap-y-3 rounded-xl border border-[#DDD5C3] bg-[#F7F3E9] p-4 text-xs sm:grid-cols-[minmax(0,12rem)_1fr]">
          <dt className="font-medium text-[#4F5A56]">Canonical SHA-256</dt>
          <dd className="break-all font-mono text-[#202725]">{props.computedRecordHashHex}</dd>

          {props.storedRecordHashHex ? (
            <>
              <dt className="font-medium text-[#4F5A56]">Committed DB hash</dt>
              <dd className="break-all font-mono text-[#202725]">{props.storedRecordHashHex}</dd>
            </>
          ) : null}

          <dt className="font-medium text-[#4F5A56]">On-chain quantity (10⁻⁶)</dt>
          <dd className="font-mono tabular-nums text-[#202725]">
            {props.quantityScaled} ({props.quantityText} {props.quantityUnit})
          </dd>

          <dt className="font-medium text-[#4F5A56]">Batch PDA (Devnet)</dt>
          <dd className="break-all font-mono">
            <a
              href={explorerUrl("address", props.derivedBatchPda)}
              target="_blank"
              rel="noreferrer"
              className="text-[#143D32] hover:underline"
            >
              {props.derivedBatchPda} ↗
            </a>
          </dd>

          <dt className="font-medium text-[#4F5A56]">Bound org signer</dt>
          <dd className="break-all font-mono text-[#202725]">
            {props.boundWalletAddress ?? "No active Devnet wallet bound (bind in Organization Settings)"}
          </dd>

          {props.chainTxSignature ? (
            <>
              <dt className="font-medium text-[#4F5A56]">Registration tx</dt>
              <dd className="break-all font-mono">
                <a
                  href={explorerUrl("tx", props.chainTxSignature)}
                  target="_blank"
                  rel="noreferrer"
                  className="text-[#143D32] hover:underline"
                >
                  {props.chainTxSignature} ↗
                </a>
              </dd>
            </>
          ) : null}

          <dt className="font-medium text-[#4F5A56]">Live Devnet account</dt>
          <dd className="text-[#202725]">
            {liveOnChain === undefined ? (
              "Checking Solana Devnet…"
            ) : liveOnChain === null ? (
              "Not registered on Solana Devnet yet"
            ) : (
              <span className="font-mono">
                Confirmed · status={liveOnChain.lifecycleStatus} · hash={short(liveOnChain.recordHashHex)}
              </span>
            )}
          </dd>
        </dl>

        {notice ? <FormAlert tone={notice.tone}>{notice.text}</FormAlert> : null}

        {txState ? (
          <TransactionProgress
            state={txState}
            operationLabel={`register_batch · ${props.batchReference}`}
            signature={activeSignature}
          />
        ) : null}

        {props.lifecycleStatus === "draft" ? (
          <div className="space-y-3">
            {!props.canPublish ? (
              <p className="text-xs text-[#4F5A56]">
                Viewers cannot publish batches. An active Owner or Editor with the organization&apos;s bound wallet
                must sign to finalize and register on Solana Devnet.
              </p>
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-3">
                  <WalletMultiButton />
                  <Button
                    type="button"
                    disabled={busy || !isBoundWalletConnected || Boolean(pendingOperation)}
                    onClick={() => setReviewOpen(true)}
                  >
                    Review &amp; Publish to Solana Devnet
                  </Button>
                  {pendingOperation ? (
                    <Button
                      type="button"
                      variant="outline"
                      disabled={busy}
                      onClick={() => {
                        setTxState("syncing");
                        void reconcileOperation({
                          operationId: pendingOperation.id,
                          txSignature: pendingOperation.tx_signature ?? undefined,
                        });
                      }}
                    >
                      Reconcile Pending Operation
                    </Button>
                  ) : null}
                </div>

                {connectedAddress && !isBoundWalletConnected ? (
                  <FormAlert tone="error">
                    <strong>Unauthorized wallet ({short(connectedAddress)}):</strong> Only the organization&apos;s
                    bound signing wallet (
                    {props.boundWalletAddress ? short(props.boundWalletAddress) : "none bound"}) can publish batches.
                  </FormAlert>
                ) : null}
              </>
            )}
          </div>
        ) : null}

        {props.operations.length > 0 ? (
          <div className="space-y-2 border-t border-[#EAE4D5] pt-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#4F5A56]">
              Chain Operation History
            </p>
            <ul className="space-y-2 text-xs">
              {props.operations.slice(0, 5).map((op) => (
                <li
                  key={op.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#EAE4D5] bg-[#F7F3E9] px-3 py-2"
                >
                  <div className="space-y-0.5">
                    <span className="font-mono font-medium text-[#202725]">{op.status}</span>
                    {op.error_message ? (
                      <p className="text-[#991b1b]">{op.error_message}</p>
                    ) : null}
                  </div>
                  {op.tx_signature ? (
                    <a
                      href={explorerUrl("tx", op.tx_signature)}
                      target="_blank"
                      rel="noreferrer"
                      className="font-mono text-[#143D32] hover:underline"
                    >
                      {short(op.tx_signature)} ↗
                    </a>
                  ) : (
                    <span className="font-mono text-[#4F5A56]">{short(op.record_hash)}</span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </CardContent>

      <Dialog
        open={reviewOpen}
        onClose={() => setReviewOpen(false)}
        title="Confirm Batch Registration on Solana Devnet"
        description="Once signed and confirmed on Devnet, draft fields, declared sources, and evidence become immutable."
        footer={
          <>
            <Button variant="outline" onClick={() => setReviewOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" onClick={() => void handleConfirmPublish()}>
              Sign &amp; Register Batch
            </Button>
          </>
        }
      >
        <dl className="space-y-2.5 text-sm">
          <div className="flex justify-between gap-4 border-b border-[#EAE4D5] pb-2">
            <dt className="text-[#4F5A56]">Batch</dt>
            <dd className="font-medium text-[#202725]">
              {props.batchName} ({props.batchReference})
            </dd>
          </div>
          <div className="flex justify-between gap-4 border-b border-[#EAE4D5] pb-2">
            <dt className="text-[#4F5A56]">Quantity</dt>
            <dd className="font-mono tabular-nums text-[#202725]">
              {formatQuantity(props.quantityText)} {props.quantityUnit}
            </dd>
          </div>
          <div className="flex justify-between gap-4 border-b border-[#EAE4D5] pb-2">
            <dt className="text-[#4F5A56]">Signer Wallet</dt>
            <dd className="font-mono text-xs text-[#202725]">
              {connectedAddress ? short(connectedAddress) : "—"}
            </dd>
          </div>
          <div className="flex flex-col gap-1 border-b border-[#EAE4D5] pb-2">
            <dt className="text-[#4F5A56]">Batch PDA</dt>
            <dd className="break-all font-mono text-xs text-[#202725]">{props.derivedBatchPda}</dd>
          </div>
          <div className="flex flex-col gap-1">
            <dt className="text-[#4F5A56]">Canonical Record SHA-256</dt>
            <dd className="break-all font-mono text-xs text-[#202725]">
              {props.computedRecordHashHex}
            </dd>
          </div>
        </dl>
      </Dialog>
    </Card>
  );
}
