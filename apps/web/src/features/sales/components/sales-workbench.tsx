"use client";

import * as React from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/form-fields";
import { ChainNoticeView, WalletGate } from "@/components/shared/chain-notice";
import { postJson, useChainAction } from "@/components/shared/use-chain-action";
import { hexToBytes32 } from "@/features/batches/canonical-hash";
import type { HeldLot } from "@/features/lineage/components/transform-workbench";
import { explorerUrl } from "@/lib/solana/config";
import {
  buildAcceptSaleIx,
  buildAcceptTransferIx,
  buildCancelSaleIx,
  buildCancelTransferIx,
  buildCreateSaleIx,
  buildInitiateTransferIx,
  buildPaySaleSolIx,
  fetchOnChainSale,
  fetchOnChainTransfer,
} from "@/lib/solana/program";
import { BankPaymentForm } from "./bank-payment-form";
import { formatQuantity } from "@/features/commodities/schemas";

type BankRow = {
  fee_status: string;
  review_status: string;
  fee_amount_minor: number;
  fee_currency: string;
  fee_reference: string;
  fee_beneficiary: string;
  review_note: string | null;
};

export type SaleRow = {
  id: string;
  batch_id: string;
  seller_organization_id: string;
  buyer_organization_id: string;
  price_lamports: number;
  payment_method: "sol" | "bank" | string;
  terms: Record<string, unknown>;
  terms_hash: string;
  status: string;
  create_tx: string | null;
  accept_tx: string | null;
  payment_tx: string | null;
  completion_tx: string | null;
  batch: { name: string; reference: string; quantity_text: string; quantity_unit: string } | null;
  seller: { name: string } | null;
  buyer: { name: string } | null;
  bank: BankRow[] | BankRow | null;
  transfers: { id: string; status: string; created_at: string }[] | null;
};

const LAMPORTS = 1_000_000_000;
const sol = (lamports: number) => (lamports / LAMPORTS).toLocaleString(undefined, { maximumFractionDigits: 9 });

const STEPS = ["Offer sent", "Accepted", "Paid", "Shipped", "Received"] as const;

/** Where a sale stands. "Shipped" (a pending sale-linked transfer) can happen before "Paid". */
function progress(s: SaleRow) {
  const shippedPending = (s.transfers ?? []).some((t) => t.status === "pending");
  const completed = s.status === "completed";
  const done = [
    s.status !== "prepared" && s.status !== "cancelled",
    ["accepted", "paid", "completed"].includes(s.status),
    ["paid", "completed"].includes(s.status),
    shippedPending || completed,
    completed,
  ];
  return { done, shippedPending, completed };
}

function Stepper({ done }: { done: boolean[] }) {
  return (
    <ol className="flex flex-wrap items-center gap-1 text-[11px]">
      {STEPS.map((label, i) => (
        <li key={label} className="flex items-center gap-1">
          <span
            className={
              done[i]
                ? "rounded-full bg-[#143D32] px-2.5 py-0.5 font-medium text-[#F7F3E9]"
                : "rounded-full border border-[#DDD5C3] bg-[#FCFBF7] px-2.5 py-0.5 text-[#66726E]"
            }
          >
            {done[i] ? "✓ " : ""}
            {label}
          </span>
          {i < STEPS.length - 1 ? <span className="text-[#C4965A]">→</span> : null}
        </li>
      ))}
    </ol>
  );
}

export function SalesWorkbench(props: {
  organizationId: string;
  organizationVerified: boolean;
  lots: HeldLot[];
  sales: SaleRow[];
  counterparties: { id: string; name: string; verification_status: string }[];
  canWrite: boolean;
  boundWallet: string | null;
  bankFee: { amountMinor: number; currency: string; beneficiary: string };
}) {
  const { run, resync, busy, notice, setNotice, connectedWallet, connection } = useChainAction();
  const [price, setPrice] = React.useState("");
  const walletOk = Boolean(props.boundWallet && connectedWallet === props.boundWallet);
  const verifiedBuyers = props.counterparties.filter((o) => o.verification_status === "verified");
  const sellableLots = props.lots.filter((l) => l.lifecycle_status === "available" && !l.reserved_by_sale);
  const syncSale = (saleId: string, action?: string) => (sig?: string) =>
    postJson("/api/sales/sync", { organizationId: props.organizationId, saleId, txSignature: sig, action });
  const syncCustody = (batchId: string) => (sig?: string) =>
    postJson("/api/custody/sync", { organizationId: props.organizationId, batchId, txSignature: sig });

  async function publishSale(s: { id: string; batch_id: string; buyer_organization_id: string; price_lamports: string | number; payment_method: string; terms_hash: string }) {
    await run({
      key: s.id,
      build: (signer) =>
        buildCreateSaleIx(connection, signer, props.organizationId, s.buyer_organization_id, s.batch_id, s.id, BigInt(s.price_lamports), s.payment_method as "sol" | "bank", hexToBytes32(s.terms_hash)),
      sync: syncSale(s.id, "create"),
      success: "Offer sent. The lot is reserved for this buyer until the sale completes or is cancelled.",
    });
  }

  async function onCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setNotice({ tone: "info", text: "Checking the lot and both organizations on Solana…" });
    const prep = await postJson<{ ok: boolean; message?: string; saleId: string; termsHashHex: string; priceLamports: string }>("/api/sales/prepare", {
      organizationId: props.organizationId,
      batchId: form.get("batchId"),
      buyerOrganizationId: form.get("buyer"),
      priceSol: form.get("price"),
      paymentMethod: form.get("method"),
      deliveryTerms: form.get("terms") || undefined,
    });
    if (!prep.ok) return setNotice({ tone: "error", text: prep.message ?? "Could not prepare the sale." });
    await publishSale({
      id: prep.saleId,
      batch_id: String(form.get("batchId")),
      buyer_organization_id: String(form.get("buyer")),
      price_lamports: prep.priceLamports,
      payment_method: String(form.get("method")),
      terms_hash: prep.termsHashHex,
    });
  }

  async function acceptOffer(s: SaleRow) {
    await run({
      key: s.id,
      build: (signer) => buildAcceptSaleIx(connection, signer, props.organizationId, s.id, BigInt(s.price_lamports), hexToBytes32(s.terms_hash)),
      sync: syncSale(s.id, "accept"),
      success: "Offer accepted. The seller can now ship the lot.",
    });
  }

  /** Fallback: pay before the seller has shipped (the lot then follows when it is shipped). */
  async function payOnly(s: SaleRow) {
    const onchain = await fetchOnChainSale(connection, s.id).catch(() => null);
    if (!onchain || onchain.status !== "accepted") return setNotice({ tone: "error", text: "This sale is not awaiting payment on Solana. Refresh it." });
    await run({
      key: s.id,
      build: (signer) => buildPaySaleSolIx(connection, signer, props.organizationId, s.id, onchain.sellerSettlement),
      sync: syncSale(s.id, "pay"),
      success: `Paid ${sol(s.price_lamports)} SOL. You can receive the lot as soon as the seller ships it.`,
    });
  }

  /**
   * Delivery versus payment: pay_sale_sol + accept_transfer in ONE transaction signed by
   * the buyer. Either the SOL moves and the lot changes hands, or nothing happens.
   */
  async function payAndReceive(s: SaleRow) {
    const [onchainSale, onchainTransfer] = await Promise.all([
      fetchOnChainSale(connection, s.id).catch(() => null),
      fetchOnChainTransfer(connection, s.batch_id).catch(() => null),
    ]);
    if (!onchainSale || onchainSale.status !== "accepted") return setNotice({ tone: "error", text: "This sale is not awaiting payment on Solana. Refresh it." });
    if (!onchainTransfer || onchainTransfer.sale !== onchainSale.address) {
      return setNotice({ tone: "error", text: "The seller has not shipped this lot yet, so nothing was charged. Refresh in a moment." });
    }
    await run({
      key: s.id,
      build: async (signer) => [
        await buildPaySaleSolIx(connection, signer, props.organizationId, s.id, onchainSale.sellerSettlement),
        await buildAcceptTransferIx(connection, signer, props.organizationId, s.batch_id, onchainTransfer.fromAuthority, onchainTransfer.sale),
      ],
      sync: async (sig) => {
        const paid = await syncSale(s.id, "pay")(sig);
        const moved = await syncCustody(s.batch_id)(sig);
        return moved.ok ? paid : moved;
      },
      success: `Paid ${sol(s.price_lamports)} SOL and received the lot in one transaction. Your organization now holds it on Solana.`,
    });
  }

  async function receive(s: SaleRow) {
    const onchainTransfer = await fetchOnChainTransfer(connection, s.batch_id).catch(() => null);
    if (!onchainTransfer) return resync(s.id, () => syncCustody(s.batch_id)(undefined));
    await run({
      key: s.id,
      build: (signer) => buildAcceptTransferIx(connection, signer, props.organizationId, s.batch_id, onchainTransfer.fromAuthority, onchainTransfer.sale),
      sync: syncCustody(s.batch_id),
      success: "Lot received. Your organization now holds it on Solana and the sale is complete.",
    });
  }

  async function ship(s: SaleRow) {
    await run({
      key: s.id,
      build: (signer) => buildInitiateTransferIx(connection, signer, props.organizationId, s.buyer_organization_id, s.batch_id, s.id),
      sync: syncCustody(s.batch_id),
      success:
        s.payment_method === "sol" && s.status === "accepted"
          ? "Lot shipped. The buyer pays and receives it in one step."
          : "Lot shipped. The buyer can now receive it.",
    });
  }

  async function withdrawShipment(s: SaleRow) {
    const onchainTransfer = await fetchOnChainTransfer(connection, s.batch_id).catch(() => null);
    if (!onchainTransfer) return resync(s.id, () => syncCustody(s.batch_id)(undefined));
    await run({
      key: s.id,
      build: (signer) => buildCancelTransferIx(connection, signer, props.organizationId, s.batch_id, onchainTransfer.fromAuthority),
      sync: syncCustody(s.batch_id),
      success: "Shipment withdrawn. The lot stays with you and stays reserved for this sale.",
    });
  }

  async function cancel(s: SaleRow) {
    await run({
      key: s.id,
      build: (signer) => buildCancelSaleIx(connection, signer, props.organizationId, s.id, s.batch_id),
      sync: syncSale(s.id, "cancel"),
      success: "Sale cancelled. The lot is free again.",
    });
  }

  /** The single next step for this viewer, or who we are waiting for. */
  function nextStep(s: SaleRow, isSeller: boolean, isBuyer: boolean, can: boolean) {
    const { shippedPending, completed } = progress(s);
    const buyer = s.buyer?.name ?? "the buyer";
    const seller = s.seller?.name ?? "the seller";
    const isSol = s.payment_method === "sol";
    const price = `${sol(s.price_lamports)} SOL`;
    const primary = (label: string, onClick: () => void) => (
      <Button size="sm" disabled={!can} onClick={onClick}>
        {label}
      </Button>
    );
    const waiting = (text: string) => <p className="text-xs text-[#4F5A56]">{text}</p>;

    if (s.status === "cancelled") return waiting("Cancelled. The lot was released.");
    if (completed) return waiting(isBuyer ? "Done. Your organization holds this lot." : `Done. ${buyer} holds this lot and the sale is paid.`);

    if (isSeller) {
      if (s.status === "prepared") return primary("Send offer (sign)", () => publishSale(s));
      if (s.status === "proposed") return waiting(`Offer sent. Waiting for ${buyer} to accept.`);
      if (!shippedPending) {
        return (
          <div className="space-y-1">
            {primary(`Ship lot to ${buyer}`, () => ship(s))}
            <p className="text-xs text-[#4F5A56]">
              {isSol
                ? s.status === "paid"
                  ? `${buyer} has paid. Ship now so they can receive it.`
                  : `Ship now: ${buyer} pays ${price} and receives the lot in one step, so payment and delivery happen together.`
                : s.status === "paid"
                  ? "Bank payment is confirmed. Ship now so the buyer can receive it."
                  : "You can ship now; the buyer can receive only after the bank payment is confirmed."}
            </p>
          </div>
        );
      }
      return waiting(
        isSol && s.status === "accepted"
          ? `Shipped. Waiting for ${buyer} to pay ${price} and receive the lot.`
          : s.status === "paid"
            ? `Shipped. Waiting for ${buyer} to receive the lot.`
            : `Shipped. ${buyer} can receive it once the bank payment is confirmed.`,
      );
    }

    if (isBuyer) {
      if (s.status === "proposed") return primary(`Accept offer (${price})`, () => acceptOffer(s));
      if (s.status === "accepted" && isSol) {
        if (shippedPending) return primary(`Pay ${price} & receive lot`, () => payAndReceive(s));
        return (
          <div className="space-y-1">
            {waiting(`Waiting for ${seller} to ship. You will pay and receive the lot in one signature.`)}
            <button type="button" disabled={!can} onClick={() => payOnly(s)} className="text-xs text-[#4F5A56] underline disabled:opacity-50">
              Pay now without waiting
            </button>
          </div>
        );
      }
      if (s.status === "accepted") return null; // bank: the bank panel below is the next step
      if (s.status === "paid") {
        return shippedPending ? primary("Receive lot", () => receive(s)) : waiting(`Paid. Waiting for ${seller} to ship.`);
      }
    }
    return null;
  }

  return (
    <div className="space-y-6">
      <WalletGate boundWallet={props.boundWallet} connectedWallet={connectedWallet} />
      <ChainNoticeView notice={notice} />

      {props.canWrite ? (
        <Card>
          <CardHeader>
            <CardTitle>Sell a lot</CardTitle>
            <CardDescription>
              Pick the lot, the buyer and the price. You sign once; the buyer then accepts the offer in their account.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {!props.organizationVerified ? (
              <p className="text-sm text-[#B91C1C]">Your organization must be platform-verified before it can sell.</p>
            ) : sellableLots.length === 0 ? (
              <p className="text-sm text-[#4F5A56]">No lots are free to sell. Lots already offered to a buyer are shown in Sales below.</p>
            ) : (
              <form onSubmit={onCreate} className="grid gap-4 sm:grid-cols-2">
                <Field id="batchId" label="Lot" required>
                  <Select id="batchId" name="batchId" required defaultValue="">
                    <option value="" disabled>Select a lot…</option>
                    {sellableLots.map((l) => (
                      <option key={l.id} value={l.id}>{l.name} ({l.reference}) · {formatQuantity(l.quantity_text)} {l.quantity_unit}</option>
                    ))}
                  </Select>
                </Field>
                <Field id="buyer" label="Buyer" required>
                  <Select id="buyer" name="buyer" required defaultValue="">
                    <option value="" disabled>Select a verified organization…</option>
                    {verifiedBuyers.map((o) => (
                      <option key={o.id} value={o.id}>{o.name}</option>
                    ))}
                  </Select>
                </Field>
                <Field id="price" label="Price (Devnet SOL)" required>
                  <Input
                    id="price"
                    name="price"
                    required
                    inputMode="decimal"
                    pattern="\d{1,6}(\.\d{1,9})?"
                    placeholder="0.25"
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                  />
                </Field>
                <Field id="method" label="Buyer pays with" required>
                  <Select id="method" name="method" defaultValue="sol">
                    <option value="sol">Devnet SOL (pay &amp; receive in one step)</option>
                    <option value="bank">Bank transfer (checked by the platform)</option>
                  </Select>
                </Field>
                <details className="sm:col-span-2">
                  <summary className="cursor-pointer text-sm text-[#143D32]">Add delivery terms (optional)</summary>
                  <Textarea id="terms" name="terms" rows={2} maxLength={1000} placeholder="FOB Djibouti, delivery within 30 days" className="mt-2" />
                </details>
                <div className="space-y-2 sm:col-span-2">
                  {price ? (
                    <p className="text-xs text-[#4F5A56]">
                      The buyer pays exactly <strong>{price} SOL</strong>. The lot is reserved for them until the sale completes or
                      is cancelled; terms cannot be edited afterwards.
                    </p>
                  ) : null}
                  <Button type="submit" disabled={Boolean(busy) || !walletOk}>Send offer (sign)</Button>
                </div>
              </form>
            )}
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Sales</CardTitle>
          <CardDescription>Each sale shows its progress and the one thing to do next. Status comes from Solana.</CardDescription>
        </CardHeader>
        <CardContent>
          {props.sales.length === 0 ? (
            <p className="text-sm text-[#4F5A56]">No sales yet.</p>
          ) : (
            <ul className="divide-y divide-[#EAE4D5]">
              {props.sales.map((s) => {
                const isSeller = s.seller_organization_id === props.organizationId;
                const isBuyer = s.buyer_organization_id === props.organizationId;
                const bank = Array.isArray(s.bank) ? s.bank[0] ?? null : s.bank;
                const can = props.canWrite && walletOk && !busy;
                const { done, shippedPending } = progress(s);
                const cancellable = (s.status === "proposed" || s.status === "accepted") && !shippedPending;
                return (
                  <li key={s.id} className="space-y-3 py-4 text-sm">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-medium text-[#202725]">
                          {s.batch?.name ?? s.batch_id} <span className="font-mono text-xs text-[#4F5A56]">{s.batch?.reference}</span>
                        </p>
                        <p className="text-xs text-[#4F5A56]">
                          {s.seller?.name} → {s.buyer?.name} · <strong>{sol(s.price_lamports)} SOL</strong> ·{" "}
                          {s.payment_method === "sol" ? "Devnet SOL" : "Bank transfer"} · you are {isSeller ? "the seller" : isBuyer ? "the buyer" : "an observer"}
                        </p>
                        {typeof s.terms.delivery_terms === "string" ? <p className="text-xs text-[#4F5A56]">Terms: {s.terms.delivery_terms}</p> : null}
                      </div>
                      {s.status === "cancelled" ? <Badge variant="neutral" dot>cancelled</Badge> : null}
                    </div>

                    {s.status !== "cancelled" ? <Stepper done={done} /> : null}

                    {props.canWrite ? nextStep(s, isSeller, isBuyer, can) : null}

                    {s.payment_method === "bank" && s.status === "accepted" ? (
                      bank ? (
                        <p className="rounded-md bg-[#F7F3E9] p-2 text-xs text-[#4F5A56]">
                          Bank payment submitted · verification fee: <strong>{bank.fee_status.replace("_", " ")}</strong> · review:{" "}
                          <strong>{bank.review_status.replace(/_/g, " ")}</strong>. The sale counts as paid only after the platform
                          records its check on Solana.
                        </p>
                      ) : isBuyer && props.canWrite ? (
                        <BankPaymentForm organizationId={props.organizationId} saleId={s.id} fee={props.bankFee} />
                      ) : (
                        <p className="text-xs text-[#4F5A56]">Waiting for the buyer to submit the bank payment.</p>
                      )
                    ) : null}

                    <div className="flex flex-wrap items-center gap-3 text-xs">
                      <button type="button" disabled={Boolean(busy)} onClick={() => resync(s.id, () => syncSale(s.id)(undefined))} className="text-[#4F5A56] underline disabled:opacity-50">
                        Refresh from Solana
                      </button>
                      {props.canWrite && isSeller && shippedPending && s.status !== "completed" ? (
                        <button type="button" disabled={!can} onClick={() => withdrawShipment(s)} className="text-[#4F5A56] underline disabled:opacity-50">
                          Withdraw shipment
                        </button>
                      ) : null}
                      {props.canWrite && (isSeller || isBuyer) && cancellable ? (
                        <button type="button" disabled={!can} onClick={() => cancel(s)} className="text-[#B91C1C] underline disabled:opacity-50">
                          Cancel sale
                        </button>
                      ) : null}
                      {([["offer", s.create_tx], ["acceptance", s.accept_tx], ["payment", s.payment_tx], ["delivery", s.completion_tx]] as const).map(([k, tx]) =>
                        tx ? (
                          <a key={k} className="font-mono text-[#143D32] underline" href={explorerUrl("tx", tx)} target="_blank" rel="noreferrer">{k} tx ↗</a>
                        ) : null,
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
