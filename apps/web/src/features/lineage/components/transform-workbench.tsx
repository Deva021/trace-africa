"use client";

import * as React from "react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/form-fields";
import { ChainNoticeView, WalletGate } from "@/components/shared/chain-notice";
import { postJson, useChainAction } from "@/components/shared/use-chain-action";
import { encodeUnitBytes, hexToBytes32 } from "@/features/batches/canonical-hash";
import { buildTransformBatchesIx } from "@/lib/solana/program";
import { formatQuantity } from "@/features/commodities/schemas";

export type HeldLot = {
  id: string;
  name: string;
  reference: string;
  commodity_code: string;
  quantity_text: string;
  quantity_unit: string;
  lifecycle_status: string;
  batch_kind: string;
  /** Set when an open sale reserves this lot on chain; only that sale can move it. */
  reserved_by_sale?: { saleId: string; buyerName: string } | null;
};

type Prepared = { ok: true; batchId: string; recordHashHex: string; quantityScaled: string; unitCode: string; parents: [string, string] };

export function TransformWorkbench(props: {
  organizationId: string;
  lots: HeldLot[];
  drafts: HeldLot[];
  canWrite: boolean;
  boundWallet: string | null;
}) {
  const { run, resync, busy, notice, setNotice, connectedWallet, connection } = useChainAction();
  const [selected, setSelected] = React.useState<string[]>([]);
  const available = props.lots.filter((l) => l.lifecycle_status === "available" && !l.reserved_by_sale);
  const walletOk = Boolean(props.boundWallet && connectedWallet === props.boundWallet);

  function toggle(id: string) {
    setSelected((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : cur.length >= 2 ? [cur[1], id] : [...cur, id]));
  }

  async function signTransform(prep: Prepared) {
    await run({
      key: prep.batchId,
      build: (signer) =>
        buildTransformBatchesIx(
          connection,
          signer,
          props.organizationId,
          prep.parents[0],
          prep.parents[1],
          prep.batchId,
          BigInt(prep.quantityScaled),
          encodeUnitBytes(prep.unitCode),
          hexToBytes32(prep.recordHashHex),
        ),
      sync: (sig) => postJson("/api/transform/reconcile", { organizationId: props.organizationId, batchId: prep.batchId, txSignature: sig }),
      success: "Transformation confirmed on Solana Devnet: both inputs consumed and the output registered with both parents in one transaction.",
    });
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (selected.length !== 2) {
      setNotice({ tone: "error", text: "Select exactly two input lots." });
      return;
    }
    const form = new FormData(event.currentTarget);
    setNotice({ tone: "info", text: "Checking inputs on Solana and preparing the output record…" });
    const prep = await postJson<Prepared | { ok: false; message: string }>("/api/transform/prepare", {
      organizationId: props.organizationId,
      parentA: selected[0],
      parentB: selected[1],
      name: form.get("name"),
      reference: form.get("reference") || undefined,
      quantity: form.get("quantity"),
      unit: form.get("unit"),
      notes: form.get("notes") || undefined,
      signerWallet: connectedWallet,
    });
    if (!prep.ok) {
      setNotice({ tone: "error", text: (prep as { message: string }).message });
      return;
    }
    setSelected([]);
    await signTransform(prep as Prepared);
  }

  async function resume(batchId: string) {
    const prep = await postJson<Prepared | { ok: false; message: string }>("/api/transform/prepare", {
      organizationId: props.organizationId,
      resumeBatchId: batchId,
    });
    if (!prep.ok) return setNotice({ tone: "error", text: (prep as { message: string }).message });
    await signTransform(prep as Prepared);
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>1 · Select exactly two input lots</CardTitle>
          <CardDescription>
            Only published lots this organization currently holds and that are available (not consumed, pending transfer or
            reserved by a sale) can be combined. Solana re-checks every condition when you sign.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {props.lots.length === 0 ? (
            <p className="text-sm text-[#4F5A56]">
              No published lots yet. Publish source lots to Solana first from{" "}
              <Link className="text-[#143D32] underline" href={`/org/${props.organizationId}/batches`}>Source Lots</Link>.
            </p>
          ) : (
            <ul className="divide-y divide-[#EAE4D5]">
              {props.lots.map((lot) => {
                const usable = lot.lifecycle_status === "available" && !lot.reserved_by_sale;
                return (
                  <li key={lot.id} className="flex flex-wrap items-center justify-between gap-3 py-2 text-sm">
                    <label className={`flex min-w-0 items-center gap-3 ${usable ? "cursor-pointer" : "opacity-60"}`}>
                      <input
                        type="checkbox"
                        disabled={!usable || !props.canWrite}
                        checked={selected.includes(lot.id)}
                        onChange={() => toggle(lot.id)}
                        className="h-4 w-4"
                      />
                      <span className="min-w-0">
                        <span className="font-medium text-[#202725]">{lot.name}</span>{" "}
                        <span className="font-mono text-xs text-[#4F5A56]">{lot.reference}</span>
                        <span className="block text-xs text-[#4F5A56]">
                          {lot.commodity_code} · {formatQuantity(lot.quantity_text)} {lot.quantity_unit}
                          {lot.batch_kind === "transformed" ? " · transformation output" : ""}
                        </span>
                      </span>
                    </label>
                    <span className="flex items-center gap-2">
                      <Badge variant={usable ? "available" : lot.lifecycle_status === "consumed" ? "neutral" : "pending"} dot>
                        {lot.reserved_by_sale ? `reserved for ${lot.reserved_by_sale.buyerName}` : lot.lifecycle_status.replace("_", " ")}
                      </Badge>
                      <Link href={`/p/${lot.id}`} className="text-xs text-[#143D32] underline">Passport</Link>
                      <Link href={`/org/${props.organizationId}/batches/${lot.id}/corrections`} className="text-xs text-[#143D32] underline">Corrections</Link>
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
          <p className="mt-3 text-xs text-[#4F5A56]">{available.length} available · {selected.length}/2 selected</p>
        </CardContent>
      </Card>

      {props.canWrite ? (
        <Card>
          <CardHeader>
            <CardTitle>2 · Define the output lot and sign</CardTitle>
            <CardDescription>
              One <code>transform_batches</code> transaction consumes both inputs and registers the output with both parent
              references. If any check fails, nothing changes.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2">
              <Field id="name" label="Output name" required>
                <Input id="name" name="name" required minLength={2} maxLength={200} placeholder="Blended washed coffee lot" />
              </Field>
              <Field id="reference" label="Reference" hint="Optional, generated if empty">
                <Input id="reference" name="reference" maxLength={64} pattern="[A-Za-z0-9][A-Za-z0-9._/\-]{0,63}" />
              </Field>
              <Field id="quantity" label="Output quantity" required>
                <Input id="quantity" name="quantity" required inputMode="decimal" pattern="\d{1,9}(\.\d{1,6})?" placeholder="950.5" />
              </Field>
              <Field id="unit" label="Unit" required>
                <Select id="unit" name="unit" defaultValue="kg">
                  {["kg", "g", "t", "lb", "ct"].map((u) => (
                    <option key={u} value={u}>{u}</option>
                  ))}
                </Select>
              </Field>
              <Field id="notes" label="Process notes" className="sm:col-span-2">
                <Textarea id="notes" name="notes" maxLength={4000} rows={2} placeholder="Hulled and blended at …" />
              </Field>
              <div className="space-y-3 sm:col-span-2">
                <WalletGate boundWallet={props.boundWallet} connectedWallet={connectedWallet} />
                <Button type="submit" disabled={Boolean(busy) || !walletOk || selected.length !== 2}>
                  Transform 2 → 1 on Solana Devnet
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : (
        <p className="text-sm text-[#4F5A56]">Viewers can inspect lots but cannot transform them.</p>
      )}

      <ChainNoticeView notice={notice} />

      {props.drafts.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Unfinished transformation outputs</CardTitle>
            <CardDescription>
              Drafts whose transaction was declined, failed or not yet synced. Sync first; sign again only if Solana shows nothing.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="divide-y divide-[#EAE4D5]">
              {props.drafts.map((d) => (
                <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 py-2 text-sm">
                  <span>
                    {d.name} <span className="font-mono text-xs text-[#4F5A56]">{d.reference}</span>
                  </span>
                  <span className="flex gap-2">
                    <Button size="sm" variant="outline" disabled={Boolean(busy)}
                      onClick={() => resync(d.id, () => postJson("/api/transform/reconcile", { organizationId: props.organizationId, batchId: d.id }))}>
                      Sync from chain
                    </Button>
                    {props.canWrite ? (
                      <Button size="sm" disabled={Boolean(busy) || !walletOk} onClick={() => resume(d.id)}>
                        Sign transformation
                      </Button>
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
