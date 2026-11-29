import type { Metadata } from "next";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requirePlatformAdmin } from "@/features/administration/server/platform-admin";
import { decideBankPayment, simulateFeeConfirmation } from "@/features/payments/actions";
import { AttestButton } from "@/features/payments/components/attest-button";
import { listBankSubmissions } from "@/features/payments/server/bank";
import { explorerUrl } from "@/lib/solana/config";
import { fetchPlatformAdmin } from "@/lib/solana/program";
import { serverConnection } from "@/lib/solana/server-sync";

export const metadata: Metadata = { title: "Bank & fee review" };
export const dynamic = "force-dynamic";

export default async function BankReviewsPage() {
  await requirePlatformAdmin("/admin/bank-reviews");
  const [rows, platformAdminWallet] = await Promise.all([
    listBankSubmissions(),
    fetchPlatformAdmin(serverConnection()).catch(() => null),
  ]);
  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <header>
        <h1 className="text-3xl font-bold tracking-tight text-[#102325]">Bank payment &amp; fee review</h1>
        <p className="mt-1 text-sm text-[#546869]">
          A receipt never marks a sale paid. Review unlocks only after the verification fee is confirmed; an approval must then
          be attested on chain by the platform admin wallet.
        </p>
        <p className="mt-2 rounded-md border border-[#e7c98a] bg-[#fff8e6] px-3 py-2 text-xs text-[#7a5a12]">
          <strong>Hackathon simulation:</strong> no bank is connected. &quot;Confirm fee (SIMULATED)&quot; is a demo stand-in for
          real fee reconciliation and is recorded as <code>confirmed_simulated</code>, never as a real bank confirmation.
        </p>
      </header>
      {rows.length === 0 ? (
        <p className="text-sm text-[#4a5d5e]">No bank payment submissions.</p>
      ) : (
        rows.map((row) => {
          const sale = Array.isArray(row.sale) ? row.sale[0] : row.sale;
          return (
            <Card key={row.id}>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle>
                    {sale?.seller?.name} → {sale?.buyer?.name}
                  </CardTitle>
                  <div className="flex gap-2">
                    <Badge variant={row.fee_status === "unpaid" ? "pending" : "ochre"} dot>
                      fee: {row.fee_status === "confirmed_simulated" ? "confirmed (SIMULATED)" : row.fee_status}
                    </Badge>
                    <Badge variant={row.review_status === "approved" ? "confirmed" : row.review_status === "rejected" ? "danger" : "neutral"} dot>
                      {row.review_status.replace(/_/g, " ")}
                    </Badge>
                    <Badge variant={sale?.status === "paid" || sale?.status === "completed" ? "confirmed" : "neutral"}>sale: {sale?.status}</Badge>
                  </div>
                </div>
                <CardDescription className="break-all font-mono text-xs">sale {sale?.id} · terms {sale?.terms_hash}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <dl className="grid grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-[12rem_1fr]">
                  <dt className="text-[#546869]">Seller payment</dt>
                  <dd>{row.seller_beneficiary} · ref <span className="font-mono">{row.seller_payment_reference}</span></dd>
                  <dt className="text-[#546869]">Receipt (private)</dt>
                  <dd>
                    {row.receiptUrl ? <a className="text-[#0d6e52] underline" href={row.receiptUrl} target="_blank" rel="noreferrer">Open (link valid 2 min)</a> : "missing"}
                    <span className="block break-all font-mono text-xs text-[#546869]">sha256 {row.receipt_sha256}</span>
                  </dd>
                  <dt className="text-[#546869]">Verification fee</dt>
                  <dd>
                    {(row.fee_amount_minor / 100).toFixed(2)} {row.fee_currency} → {row.fee_beneficiary} · ref <span className="font-mono">{row.fee_reference}</span>
                  </dd>
                  {row.decision_hash ? (
                    <>
                      <dt className="text-[#546869]">Decision hash</dt>
                      <dd className="break-all font-mono text-xs">{row.decision_hash}</dd>
                    </>
                  ) : null}
                  {row.attestation_tx ? (
                    <>
                      <dt className="text-[#546869]">Attestation tx</dt>
                      <dd><a className="font-mono text-xs text-[#0d6e52] underline" href={explorerUrl("tx", row.attestation_tx)} target="_blank" rel="noreferrer">{row.attestation_tx.slice(0, 20)}… ↗</a></dd>
                    </>
                  ) : null}
                </dl>
                {row.fee_status === "unpaid" ? (
                  <form action={simulateFeeConfirmation}>
                    <input type="hidden" name="submissionId" value={row.id} />
                    <p className="mb-2 text-xs text-[#7a5a12]">Review is blocked until the verification fee is confirmed.</p>
                    <Button size="sm" variant="secondary" type="submit">Confirm fee (SIMULATED)</Button>
                  </form>
                ) : null}
                {row.review_status === "ready_for_review" ? (
                  <form action={decideBankPayment} className="flex flex-wrap items-end gap-2">
                    <input type="hidden" name="submissionId" value={row.id} />
                    <label className="flex-1 text-xs text-[#546869]">
                      Review note
                      <input name="note" maxLength={2000} className="mt-1 block w-full rounded-md border border-[#dce4e0] px-2 py-1 text-sm" />
                    </label>
                    <Button size="sm" type="submit" name="decision" value="approved">Approve</Button>
                    <Button size="sm" variant="danger" type="submit" name="decision" value="rejected">Reject</Button>
                  </form>
                ) : null}
                {row.review_status === "approved" && sale && sale.status === "accepted" && row.decision_hash ? (
                  <AttestButton saleId={sale.id} termsHash={sale.terms_hash} decisionHash={row.decision_hash} platformAdminWallet={platformAdminWallet} />
                ) : null}
              </CardContent>
            </Card>
          );
        })
      )}
    </div>
  );
}
