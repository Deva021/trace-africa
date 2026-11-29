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
  buildCancelSaleIx,
  buildCreateSaleIx,
  buildInitiateTransferIx,
  buildPaySaleSolIx,
  fetchOnChainSale,
} from "@/lib/solana/program";
import { BankPaymentForm } from "./bank-payment-form";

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
  bank: { fee_status: string; review_status: string; fee_amount_minor: number; fee_currency: string; fee_reference: string; fee_beneficiary: string; review_note: string | null }[] | { fee_status: string; review_status: string; fee_amount_minor: number; fee_currency: string; fee_reference: string; fee_beneficiary: string; review_note: string | null } | null;
};

const LAMPORTS = 1_000_000_000;
const sol = (lamports: number) => (lamports / LAMPORTS).toLocaleString(undefined, { maximumFractionDigits: 9 });

const STATUS_VARIANT: Record<string, "draft" | "pending" | "available" | "confirmed" | "neutral" | "danger"> = {
  prepared: "draft",
  proposed: "pending",
  accepted: "available",
  paid: "confirmed",
  completed: "confirmed",
  cancelled: "neutral",
};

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
  const walletOk = Boolean(props.boundWallet && connectedWallet === props.boundWallet);
  const verifiedBuyers = props.counterparties.filter((o) => o.verification_status === "verified");
  const syncSale = (saleId: string, action?: string) => (sig?: string) =>
    postJson("/api/sales/sync", { organizationId: props.organizationId, saleId, txSignature: sig, action });

  async function publishSale(s: { id: string; batch_id: string; buyer_organization_id: string; price_lamports: string | number; payment_method: string; terms_hash: string }) {
    await run({
      key: s.id,
      build: (signer) =>
        buildCreateSaleIx(connection, signer, props.organizationId, s.buyer_organization_id, s.batch_id, s.id, BigInt(s.price_lamports), s.payment_method as "sol" | "bank", hexToBytes32(s.terms_hash)),
      sync: syncSale(s.id, "create"),
      success: "Sale proposed on Solana. The lot is now reserved for this buyer until the sale completes or is cancelled.",
    });
  }

  async function onCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setNotice({ tone: "info", text: "Checking the lot and both organizations, fixing the terms…" });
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

  async function accept(s: SaleRow) {
    await run({
      key: s.id,
      build: (signer) => buildAcceptSaleIx(connection, signer, props.organizationId, s.id, BigInt(s.price_lamports), hexToBytes32(s.terms_hash)),
      sync: syncSale(s.id, "accept"),
      success: "Terms accepted on Solana. Payment is now required before custody can complete.",
    });
  }

  async function pay(s: SaleRow) {
    const onchain = await fetchOnChainSale(connection, s.id).catch(() => null);
    if (!onchain || onchain.status !== "accepted") return setNotice({ tone: "error", text: "This sale is not awaiting payment on chain. Sync from chain." });
    await run({
      key: s.id,
      build: (signer) => buildPaySaleSolIx(connection, signer, props.organizationId, s.id, onchain.sellerSettlement),
      sync: syncSale(s.id, "pay"),
      success: `Paid exactly ${sol(s.price_lamports)} SOL to the seller's settlement wallet; the sale is marked paid in the same transaction.`,
    });
  }

  async function cancel(s: SaleRow) {
    await run({
      key: s.id,
      build: (signer) => buildCancelSaleIx(connection, signer, props.organizationId, s.id, s.batch_id),
      sync: syncSale(s.id, "cancel"),
      success: "Sale cancelled on Solana; the lot reservation is released.",
    });
  }

  async function shipToBuyer(s: SaleRow) {
    await run({
      key: s.id,
      build: (signer) => buildInitiateTransferIx(connection, signer, props.organizationId, s.buyer_organization_id, s.batch_id, s.id),
      sync: (sig) => postJson("/api/custody/sync", { organizationId: props.organizationId, batchId: s.batch_id, txSignature: sig }),
      success: "Sale-linked custody transfer initiated. The buyer can accept custody only after the sale is paid.",
    });
  }

  return (
    <div className="space-y-6">
      <WalletGate boundWallet={props.boundWallet} connectedWallet={connectedWallet} />
      <ChainNoticeView notice={notice} />

      {props.canWrite ? (
        <Card>
          <CardHeader>
            <CardTitle>Propose a sale</CardTitle>
            <CardDescription>
              Seller and buyer must both be platform-verified (checked again on chain). The terms are hashed and committed; they
              cannot be edited afterwards, only cancelled before payment.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {!props.organizationVerified ? (
              <p className="text-sm text-[#B91C1C]">Your organization must be platform-verified before it can sell.</p>
            ) : (
              <form onSubmit={onCreate} className="grid gap-4 sm:grid-cols-2">
                <Field id="batchId" label="Lot" required>
                  <Select id="batchId" name="batchId" required defaultValue="">
                    <option value="" disabled>Select an available lot…</option>
                    {props.lots.filter((l) => l.lifecycle_status === "available").map((l) => (
                      <option key={l.id} value={l.id}>{l.name} ({l.reference}) · {l.quantity_text} {l.quantity_unit}</option>
                    ))}
                  </Select>
                </Field>
                <Field id="buyer" label="Buyer (verified organizations)" required>
                  <Select id="buyer" name="buyer" required defaultValue="">
                    <option value="" disabled>Select buyer…</option>
                    {verifiedBuyers.map((o) => (
                      <option key={o.id} value={o.id}>{o.name}</option>
                    ))}
                  </Select>
                </Field>
                <Field id="price" label="Price (SOL, Devnet)" required>
                  <Input id="price" name="price" required inputMode="decimal" pattern="\d{1,6}(\.\d{1,9})?" placeholder="0.25" />
                </Field>
                <Field id="method" label="Payment method" required>
                  <Select id="method" name="method" defaultValue="sol">
                    <option value="sol">Devnet SOL (atomic on-chain payment)</option>
                    <option value="bank">Bank transfer + platform verification</option>
                  </Select>
                </Field>
                <Field id="terms" label="Delivery terms" className="sm:col-span-2">
                  <Textarea id="terms" name="terms" rows={2} maxLength={1000} placeholder="FOB Djibouti, delivery within 30 days" />
                </Field>
                <div className="sm:col-span-2">
                  <Button type="submit" disabled={Boolean(busy) || !walletOk}>Sign &amp; propose sale</Button>
                </div>
              </form>
            )}
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Sales</CardTitle>
          <CardDescription>Status shown here is synchronized from the on-chain SaleAccount.</CardDescription>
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
                return (
                  <li key={s.id} className="space-y-2 py-4 text-sm">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-medium text-[#202725]">
                          {s.batch?.name ?? s.batch_id} <span className="font-mono text-xs text-[#4F5A56]">{s.batch?.reference}</span>
                        </p>
                        <p className="text-xs text-[#4F5A56]">
                          {s.seller?.name} → {s.buyer?.name} · <strong>{sol(s.price_lamports)} SOL</strong> ·{" "}
                          {s.payment_method === "sol" ? "Devnet SOL" : "Bank transfer"} · you are {isSeller ? "seller" : isBuyer ? "buyer" : "observer"}
                        </p>
                        <p className="break-all font-mono text-[11px] text-[#66726E]">terms sha256 {s.terms_hash}</p>
                        {typeof s.terms.delivery_terms === "string" ? <p className="text-xs text-[#4F5A56]">Terms: {s.terms.delivery_terms}</p> : null}
                      </div>
                      <Badge variant={STATUS_VARIANT[s.status] ?? "neutral"} dot>
                        {s.status === "prepared" ? "not on chain yet" : s.status}
                      </Badge>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" variant="ghost" disabled={Boolean(busy)} onClick={() => resync(s.id, () => syncSale(s.id)(undefined))}>Sync from chain</Button>
                      {isSeller && s.status === "prepared" ? (
                        <Button size="sm" disabled={!can} onClick={() => publishSale(s)}>Sign &amp; propose</Button>
                      ) : null}
                      {isBuyer && s.status === "proposed" ? (
                        <Button size="sm" disabled={!can} onClick={() => accept(s)}>Accept terms ({sol(s.price_lamports)} SOL)</Button>
                      ) : null}
                      {isBuyer && s.status === "accepted" && s.payment_method === "sol" ? (
                        <Button size="sm" disabled={!can} onClick={() => pay(s)}>Pay {sol(s.price_lamports)} SOL</Button>
                      ) : null}
                      {isSeller && (s.status === "accepted" || s.status === "paid") ? (
                        <Button size="sm" variant="outline" disabled={!can} onClick={() => shipToBuyer(s)}>Initiate custody transfer to buyer</Button>
                      ) : null}
                      {(isSeller || isBuyer) && (s.status === "proposed" || s.status === "accepted") ? (
                        <Button size="sm" variant="danger" disabled={!can} onClick={() => cancel(s)}>Cancel sale</Button>
                      ) : null}
                    </div>
                    <p className="flex flex-wrap gap-3 text-xs">
                      {([["create", s.create_tx], ["accept", s.accept_tx], ["payment", s.payment_tx], ["completion", s.completion_tx]] as const).map(([k, tx]) =>
                        tx ? (
                          <a key={k} className="font-mono text-[#143D32] underline" href={explorerUrl("tx", tx)} target="_blank" rel="noreferrer">{k} tx ↗</a>
                        ) : null,
                      )}
                    </p>
                    {s.payment_method === "bank" && s.status === "accepted" ? (
                      bank ? (
                        <p className="rounded-md bg-[#F7F3E9] p-2 text-xs text-[#4F5A56]">
                          Bank evidence submitted · verification fee: <strong>{bank.fee_status.replace("_", " ")}</strong> · review:{" "}
                          <strong>{bank.review_status.replace(/_/g, " ")}</strong>. A receipt alone never marks the sale paid; only the
                          platform&apos;s on-chain attestation does.
                        </p>
                      ) : isBuyer && props.canWrite ? (
                        <BankPaymentForm organizationId={props.organizationId} saleId={s.id} fee={props.bankFee} />
                      ) : (
                        <p className="text-xs text-[#4F5A56]">Waiting for the buyer to submit bank payment evidence.</p>
                      )
                    ) : null}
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
