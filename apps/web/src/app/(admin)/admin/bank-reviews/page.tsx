import type { Metadata } from "next";
import Link from "next/link";
import { PageContainer } from "@/components/layouts/page-container";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Eyebrow } from "@/components/ui/eyebrow";
import { EmptyState } from "@/components/ui/states";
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
    <PageContainer width="wide">
      <header className="space-y-3 border-b border-[#DDD5C3] pb-6">
        <Link
          href="/admin"
          className="text-sm font-medium text-[#143D32] underline-offset-4 hover:underline"
        >
          ← Admin Overview
        </Link>
        <div className="pt-1">
          <Eyebrow tone="copper">Bank Attestation Queue</Eyebrow>
        </div>
        <h1 className="text-3xl font-medium tracking-[-0.03em] text-[#202725]">
          Bank payment &amp; fee review
        </h1>
        <p className="text-sm leading-relaxed text-[#4F5A56]">
          A receipt never marks a sale paid. Review unlocks only after the verification fee is confirmed; an approval must then
          be attested on chain by the platform admin wallet.
        </p>
        <div className="flex items-start gap-2.5 rounded-lg border border-[#DFCCA8] bg-[#FBF4E6] px-4 py-3 text-xs leading-relaxed text-[#8C6330]">
          <span aria-hidden="true" className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-[1px] bg-[#C4965A]" />
          <div>
            <strong>Hackathon simulation:</strong> no bank is connected. &quot;Confirm fee (SIMULATED)&quot; is a demo stand-in for
            real fee reconciliation and is recorded as <code className="font-mono">confirmed_simulated</code>, never as a real bank confirmation.
          </div>
        </div>
      </header>

      {rows.length === 0 ? (
        <EmptyState
          badge="Queue Clear"
          title="No bank payment submissions"
          description="Buyer bank wire receipts and verification fee records will appear here when submitted for review."
        />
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
                  <div className="flex flex-wrap gap-2">
                    <Badge variant={row.fee_status === "unpaid" ? "pending" : "ochre"} dot>
                      fee: {row.fee_status === "confirmed_simulated" ? "confirmed (SIMULATED)" : row.fee_status}
                    </Badge>
                    <Badge
                      variant={
                        row.review_status === "approved"
                          ? "confirmed"
                          : row.review_status === "rejected"
                            ? "danger"
                            : "neutral"
                      }
                      dot
                    >
                      {row.review_status.replace(/_/g, " ")}
                    </Badge>
                    <Badge variant={sale?.status === "paid" || sale?.status === "completed" ? "confirmed" : "neutral"}>
                      sale: {sale?.status}
                    </Badge>
                  </div>
                </div>
                <CardDescription className="break-all font-mono text-xs">
                  sale {sale?.id} · terms {sale?.terms_hash}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4 text-sm">
                <dl className="grid grid-cols-1 gap-x-4 gap-y-2 text-sm sm:grid-cols-[12rem_1fr]">
                  <dt className="text-[#4F5A56]">Seller payment</dt>
                  <dd className="text-[#202725]">
                    {row.seller_beneficiary} · ref <span className="font-mono">{row.seller_payment_reference}</span>
                  </dd>
                  <dt className="text-[#4F5A56]">Receipt (private)</dt>
                  <dd>
                    {row.receiptUrl ? (
                      <a
                        className="font-medium text-[#143D32] underline underline-offset-4"
                        href={row.receiptUrl}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Open (link valid 2 min)
                      </a>
                    ) : (
                      "missing"
                    )}
                    <span className="mt-0.5 block break-all font-mono text-xs text-[#66726E]">
                      sha256 {row.receipt_sha256}
                    </span>
                  </dd>
                  <dt className="text-[#4F5A56]">Verification fee</dt>
                  <dd className="text-[#202725]">
                    <span className="font-mono">{(row.fee_amount_minor / 100).toFixed(2)} {row.fee_currency}</span> →{" "}
                    {row.fee_beneficiary} · ref <span className="font-mono">{row.fee_reference}</span>
                  </dd>
                  {row.decision_hash ? (
                    <>
                      <dt className="text-[#4F5A56]">Decision hash</dt>
                      <dd className="break-all font-mono text-xs text-[#202725]">{row.decision_hash}</dd>
                    </>
                  ) : null}
                  {row.attestation_tx ? (
                    <>
                      <dt className="text-[#4F5A56]">Attestation tx</dt>
                      <dd>
                        <a
                          className="font-mono text-xs text-[#143D32] underline underline-offset-2"
                          href={explorerUrl("tx", row.attestation_tx)}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {row.attestation_tx.slice(0, 20)}… ↗
                        </a>
                      </dd>
                    </>
                  ) : null}
                </dl>
                {row.fee_status === "unpaid" ? (
                  <form action={simulateFeeConfirmation} className="border-t border-[#EAE4D5] pt-4">
                    <input type="hidden" name="submissionId" value={row.id} />
                    <p className="mb-2 text-xs text-[#8C6330]">
                      Review is blocked until the verification fee is confirmed.
                    </p>
                    <Button size="sm" variant="secondary" type="submit">
                      Confirm fee (SIMULATED)
                    </Button>
                  </form>
                ) : null}
                {row.review_status === "ready_for_review" ? (
                  <form action={decideBankPayment} className="flex flex-wrap items-end gap-2 border-t border-[#EAE4D5] pt-4">
                    <input type="hidden" name="submissionId" value={row.id} />
                    <label className="min-w-[14rem] flex-1 text-xs font-medium text-[#4F5A56]">
                      Review note
                      <input
                        name="note"
                        maxLength={2000}
                        className="mt-1 block h-9 w-full rounded-md border border-[#D4CCB8] bg-white px-3 text-sm text-[#202725] focus:border-[#143D32] focus:outline-none focus:ring-2 focus:ring-[#143D32]/15"
                      />
                    </label>
                    <Button size="sm" type="submit" name="decision" value="approved">
                      Approve
                    </Button>
                    <Button size="sm" variant="danger" type="submit" name="decision" value="rejected">
                      Reject
                    </Button>
                  </form>
                ) : null}
                {row.review_status === "approved" && sale && sale.status === "accepted" && row.decision_hash ? (
                  <div className="border-t border-[#EAE4D5] pt-4">
                    <AttestButton
                      saleId={sale.id}
                      termsHash={sale.terms_hash}
                      decisionHash={row.decision_hash}
                      platformAdminWallet={platformAdminWallet}
                    />
                  </div>
                ) : null}
              </CardContent>
            </Card>
          );
        })
      )}
    </PageContainer>
  );
}
