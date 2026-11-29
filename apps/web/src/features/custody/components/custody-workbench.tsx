"use client";

import * as React from "react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select } from "@/components/ui/form-fields";
import { ChainNoticeView, WalletGate } from "@/components/shared/chain-notice";
import { postJson, useChainAction } from "@/components/shared/use-chain-action";
import type { HeldLot } from "@/features/lineage/components/transform-workbench";
import { explorerUrl } from "@/lib/solana/config";
import {
  buildAcceptTransferIx,
  buildCancelTransferIx,
  buildInitiateTransferIx,
  fetchOnChainOrganization,
  fetchOnChainTransfer,
} from "@/lib/solana/program";
import { formatQuantity } from "@/features/commodities/schemas";

export type TransferRow = {
  id: string;
  batch_id: string;
  from_organization_id: string;
  to_organization_id: string;
  sale_id: string | null;
  status: string;
  initiate_tx: string | null;
  resolve_tx: string | null;
  created_at: string;
  batch: { name: string; reference: string; quantity_text: string; quantity_unit: string } | null;
  from_org: { name: string } | null;
  to_org: { name: string } | null;
};

export function CustodyWorkbench(props: {
  organizationId: string;
  lots: HeldLot[];
  transfers: TransferRow[];
  counterparties: { id: string; name: string }[];
  canWrite: boolean;
  boundWallet: string | null;
}) {
  const { run, resync, busy, notice, setNotice, connectedWallet, connection } = useChainAction();
  const [target, setTarget] = React.useState<Record<string, string>>({});
  const walletOk = Boolean(props.boundWallet && connectedWallet === props.boundWallet);
  const sync = (batchId: string) => (sig?: string) =>
    postJson("/api/custody/sync", { organizationId: props.organizationId, batchId, txSignature: sig });

  async function initiate(lot: HeldLot) {
    const to = target[lot.id];
    if (!to) return setNotice({ tone: "error", text: "Choose the receiving organization." });
    const receiver = await fetchOnChainOrganization(connection, to).catch(() => null);
    if (!receiver) return setNotice({ tone: "error", text: "The receiving organization has not registered its wallet on Solana yet." });
    await run({
      key: lot.id,
      build: (signer) => buildInitiateTransferIx(connection, signer, props.organizationId, to, lot.id, null),
      sync: sync(lot.id),
      success: "Transfer initiated. Your organization remains custodian until the receiver signs acceptance.",
    });
  }

  async function resolve(row: TransferRow, action: "accept" | "cancel") {
    const onchain = await fetchOnChainTransfer(connection, row.batch_id).catch(() => null);
    if (!onchain) {
      return resync(row.id, () => sync(row.batch_id)(undefined));
    }
    await run({
      key: row.id,
      build: (signer) =>
        action === "accept"
          ? buildAcceptTransferIx(connection, signer, props.organizationId, row.batch_id, onchain.fromAuthority, onchain.sale)
          : buildCancelTransferIx(connection, signer, props.organizationId, row.batch_id, onchain.fromAuthority),
      sync: sync(row.batch_id),
      success: action === "accept" ? "Custody accepted. Your organization is now the on-chain custodian." : "Transfer closed. Custody did not change.",
    });
  }

  const pending = props.transfers.filter((t) => t.status === "pending");
  const history = props.transfers.filter((t) => t.status !== "pending");

  return (
    <div className="space-y-6">
      <WalletGate boundWallet={props.boundWallet} connectedWallet={connectedWallet} />
      <ChainNoticeView notice={notice} />

      <Card>
        <CardHeader>
          <CardTitle>Pending transfers</CardTitle>
          <CardDescription>Custody changes only when the receiving organization&apos;s authority wallet signs acceptance.</CardDescription>
        </CardHeader>
        <CardContent>
          {pending.length === 0 ? (
            <p className="text-sm text-[#4F5A56]">No pending transfers.</p>
          ) : (
            <ul className="divide-y divide-[#EAE4D5]">
              {pending.map((t) => {
                const incoming = t.to_organization_id === props.organizationId;
                return (
                  <li key={t.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                    <div className="min-w-0">
                      <p className="font-medium text-[#202725]">
                        {t.batch?.name ?? t.batch_id}{" "}
                        <span className="font-mono text-xs text-[#4F5A56]">{t.batch?.reference}</span>
                      </p>
                      <p className="text-xs text-[#4F5A56]">
                        {incoming ? `Incoming from ${t.from_org?.name ?? "?"}` : `Outgoing to ${t.to_org?.name ?? "?"}`} ·{" "}
                        {t.batch ? formatQuantity(t.batch.quantity_text) : ""} {t.batch?.quantity_unit}
                        {t.sale_id ? (
                          <>
                            {" · part of a sale · "}
                            <Link className="text-[#143D32] underline" href={`/org/${props.organizationId}/sales`}>open the sale</Link>
                          </>
                        ) : (
                          " · non-sale transfer"
                        )}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" variant="ghost" disabled={Boolean(busy)} onClick={() => resync(t.id, () => sync(t.batch_id)(undefined))}>
                        Sync from chain
                      </Button>
                      {props.canWrite && incoming ? (
                        <>
                          <Button size="sm" disabled={Boolean(busy) || !walletOk} onClick={() => resolve(t, "accept")}>Accept custody</Button>
                          <Button size="sm" variant="outline" disabled={Boolean(busy) || !walletOk} onClick={() => resolve(t, "cancel")}>Reject</Button>
                        </>
                      ) : null}
                      {props.canWrite && !incoming ? (
                        <Button size="sm" variant="outline" disabled={Boolean(busy) || !walletOk} onClick={() => resolve(t, "cancel")}>Cancel transfer</Button>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Lots in your custody</CardTitle>
          <CardDescription>Start a non-sale custody transfer. Lots reserved by a sale are transferred from Sales &amp; Payments.</CardDescription>
        </CardHeader>
        <CardContent>
          {props.lots.length === 0 ? (
            <p className="text-sm text-[#4F5A56]">This organization holds no published lots.</p>
          ) : (
            <ul className="divide-y divide-[#EAE4D5]">
              {props.lots.map((lot) => (
                <li key={lot.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                  <div className="min-w-0">
                    <p className="font-medium text-[#202725]">
                      {lot.name} <span className="font-mono text-xs text-[#4F5A56]">{lot.reference}</span>
                    </p>
                    <p className="text-xs text-[#4F5A56]">
                      {formatQuantity(lot.quantity_text)} {lot.quantity_unit} ·{" "}
                      <Link className="text-[#143D32] underline" href={`/p/${lot.id}`}>Passport</Link>
                    </p>
                  </div>
                  {lot.reserved_by_sale ? (
                    <span className="flex flex-wrap items-center gap-2">
                      <Badge variant="pending" dot>Reserved for sale to {lot.reserved_by_sale.buyerName}</Badge>
                      <Link className="text-xs font-medium text-[#143D32] underline" href={`/org/${props.organizationId}/sales`}>
                        Ship it from the sale →
                      </Link>
                    </span>
                  ) : lot.lifecycle_status === "available" && props.canWrite ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <Select
                        aria-label="Receiving organization"
                        value={target[lot.id] ?? ""}
                        onChange={(e) => setTarget((cur) => ({ ...cur, [lot.id]: e.target.value }))}
                        className="w-56"
                      >
                        <option value="">Transfer to…</option>
                        {props.counterparties.map((o) => (
                          <option key={o.id} value={o.id}>{o.name}</option>
                        ))}
                      </Select>
                      <Button size="sm" disabled={Boolean(busy) || !walletOk || !target[lot.id]} onClick={() => initiate(lot)}>
                        Initiate transfer
                      </Button>
                    </div>
                  ) : (
                    <Badge variant={lot.lifecycle_status === "available" ? "available" : "neutral"} dot>
                      {lot.lifecycle_status.replace("_", " ")}
                    </Badge>
                  )}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {history.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Transfer history</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="divide-y divide-[#EAE4D5] text-sm">
              {history.map((t) => (
                <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span>
                    {t.batch?.name ?? t.batch_id} · {t.from_org?.name} → {t.to_org?.name}
                  </span>
                  <span className="flex items-center gap-2">
                    <Badge variant={t.status === "accepted" ? "confirmed" : "neutral"} dot>{t.status}</Badge>
                    {t.resolve_tx ? (
                      <a className="font-mono text-xs text-[#143D32] underline" href={explorerUrl("tx", t.resolve_tx)} target="_blank" rel="noreferrer">tx ↗</a>
                    ) : null}
                  </span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
