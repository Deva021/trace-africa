"use client";

import * as React from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { Transaction, type PublicKey, type TransactionInstruction } from "@solana/web3.js";
import { useRouter } from "next/navigation";
import idl from "@/lib/solana/idl/traceafrica.json";

export type ChainNotice = { tone: "error" | "success" | "info"; text: string; signature?: string };

/** Plain-language next step for the program errors users actually hit in the UI. */
const ERROR_HINTS: Record<number, string> = {
  6011: "This lot is reserved by a sale or already moving. Finish it from Sales & Payments.",
  6012: "Your organization is not the current holder of this lot.",
  6016: "Both organizations must be registered and verified on Solana before they can trade.",
  6019: "The sale is not paid yet. Custody can change only after payment.",
};

const PROGRAM_ERRORS = new Map<number, string>(
  (idl.errors ?? []).map((e: { code: number; msg?: string; name: string }) => [e.code, e.msg ?? e.name]),
);

/** Turns wallet / simulation / program failures into a readable message. */
export function describeChainError(error: unknown): string {
  const text = error instanceof Error ? `${error.message} ${(error as { logs?: string[] }).logs?.join(" ") ?? ""}` : String(error);
  if (/reject|denied|cancel/i.test(text)) return "Signature request was declined in the wallet. Nothing was sent.";
  const hex = /custom program error: 0x([0-9a-f]+)/i.exec(text);
  const dec = /"Custom":\s*(\d+)|Error Number: (\d+)/.exec(text);
  const code = hex ? parseInt(hex[1], 16) : dec ? Number(dec[1] ?? dec[2]) : null;
  if (code !== null && PROGRAM_ERRORS.has(code)) {
    const hint = ERROR_HINTS[code];
    return `Rejected by the TraceAfrica program: ${PROGRAM_ERRORS.get(code)}.${hint ? ` ${hint}` : ""}`;
  }
  if (code === 3012 || /AccountNotInitialized/.test(text)) {
    return "A required on-chain record does not exist yet (for example the seller has not shipped, or an organization is not registered on Solana). Nothing was charged.";
  }
  if (code === 2040) return "Rejected by the TraceAfrica program: the same lot was supplied twice.";
  if (/already in use/i.test(text)) return "Rejected on chain: this record already exists (duplicate operation).";
  if (/insufficient (funds|lamports)/i.test(text)) return "The connected wallet does not have enough Devnet SOL.";
  return error instanceof Error ? error.message : "Transaction failed.";
}

export async function postJson<T = { ok: boolean; message?: string }>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return (await res.json().catch(() => ({ ok: false, message: `Request failed (${res.status}).` }))) as T;
}

/**
 * Wallet-signed on-chain action followed by server-side reconciliation. The UI only
 * reports success after the server re-read the chain; a failed or declined transaction
 * is never shown as successful.
 */
export function useChainAction() {
  const { connection } = useConnection();
  const { publicKey, sendTransaction } = useWallet();
  const router = useRouter();
  const [busy, setBusy] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<ChainNotice | null>(null);

  const run = React.useCallback(
    async (opts: {
      key: string;
      /** One instruction, or several that must succeed or fail together in ONE transaction. */
      build: (signer: PublicKey) => Promise<TransactionInstruction | TransactionInstruction[]>;
      sync: (signature: string | undefined) => Promise<{ ok: boolean; message?: string }>;
      success: string;
    }) => {
      if (!publicKey) {
        setNotice({ tone: "error", text: "Connect your organization's bound Solana wallet first." });
        return false;
      }
      setBusy(opts.key);
      setNotice({ tone: "info", text: "Waiting for your wallet signature…" });
      let signature: string | undefined;
      try {
        const built = await opts.build(publicKey);
        const latest = await connection.getLatestBlockhash("confirmed");
        signature = await sendTransaction(new Transaction().add(...(Array.isArray(built) ? built : [built])), connection);
        setNotice({ tone: "info", text: "Submitted. Confirming on Solana Devnet…", signature });
        const confirmation = await connection.confirmTransaction({ signature, ...latest }, "confirmed");
        if (confirmation.value.err) {
          await opts.sync(signature).catch(() => null);
          setNotice({ tone: "error", text: `Solana rejected the transaction: ${JSON.stringify(confirmation.value.err)}`, signature });
          setBusy(null);
          router.refresh();
          return false;
        }
      } catch (error) {
        setNotice({ tone: "error", text: describeChainError(error), signature });
        setBusy(null);
        return false;
      }
      setNotice({ tone: "info", text: "Confirmed on chain. Verifying and syncing records…", signature });
      const result = await opts.sync(signature).catch(() => ({ ok: false, message: "Network error while syncing." }));
      setNotice(
        result.ok
          ? { tone: "success", text: opts.success, signature }
          : { tone: "error", text: `${result.message ?? "Sync failed."} The transaction is on chain; use "Sync from chain" to retry without re-sending.`, signature },
      );
      setBusy(null);
      router.refresh();
      return result.ok;
    },
    [connection, publicKey, sendTransaction, router],
  );

  /** Re-sync from chain without sending anything (recovery after interruptions). */
  const resync = React.useCallback(
    async (key: string, sync: () => Promise<{ ok: boolean; message?: string }>) => {
      setBusy(key);
      const result = await sync().catch(() => ({ ok: false, message: "Network error while syncing." }));
      setNotice(result.ok ? { tone: "success", text: "Records synchronized with Solana Devnet." } : { tone: "error", text: result.message ?? "Sync failed." });
      setBusy(null);
      router.refresh();
    },
    [router],
  );

  return { run, resync, busy, notice, setNotice, connectedWallet: publicKey?.toBase58() ?? null, connection };
}
