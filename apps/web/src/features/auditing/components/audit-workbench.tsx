"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FormAlert } from "@/features/auth/components/auth-field";
import type { AuditFinding, AuditVerdict } from "../evaluator";
import type { SupplyChainAuditRecord } from "../server/audits";
import { formatQuantity } from "@/features/commodities/schemas";

export interface AuditableLotSummary {
  id: string;
  name: string;
  reference: string;
  batch_kind: string;
  commodity_code: string;
  quantity_text: string;
  quantity_unit: string;
  lifecycle_status: string;
  record_hash: string | null;
}

function verdictVariant(verdict: AuditVerdict): "confirmed" | "pending" | "danger" {
  if (verdict === "pass") return "confirmed";
  if (verdict === "warn") return "pending";
  return "danger";
}

function severityVariant(severity: AuditFinding["severity"]): "available" | "pending" | "danger" {
  if (severity === "info") return "available";
  if (severity === "warning") return "pending";
  return "danger";
}

export function AuditWorkbench(props: {
  organizationId: string;
  lots: AuditableLotSummary[];
  initialHistory: SupplyChainAuditRecord[];
}) {
  const router = useRouter();
  const [reports, setReports] = React.useState<SupplyChainAuditRecord[]>(props.initialHistory);
  const [runningBatchId, setRunningBatchId] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<{ tone: "error" | "success" | "info"; text: string } | null>(null);

  async function runAudit(batchId: string) {
    setRunningBatchId(batchId);
    setNotice({ tone: "info", text: "Recomputing canonical SHA-256, checking Solana Devnet account, and auditing 2-to-1 lineage…" });
    try {
      const res = await fetch("/api/audits/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          organizationId: props.organizationId,
          batchId,
          triggerMode: "manual",
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setNotice({ tone: "error", text: data.message ?? "Audit could not be completed." });
        return;
      }
      const report = data.audit as SupplyChainAuditRecord;
      setReports((prev) => [report, ...prev.filter((r) => r.id !== report.id)]);
      setNotice({
        tone: report.verdict === "fail" ? "error" : "success",
        text: report.summary,
      });
      router.refresh();
    } catch {
      setNotice({ tone: "error", text: "Network error while running supply-chain audit." });
    } finally {
      setRunningBatchId(null);
    }
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Published lots eligible for audit</CardTitle>
          <CardDescription>
            Read-only cryptographic and provenance auditor (T3.6). Independently recomputes canonical SHA-256 commitments,
            verifies the live Solana Devnet <code>BatchAccount</code>, checks 2-to-1 transformation mass balance, and cites
            every supporting record. The auditor never alters on-chain or database state.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {notice ? <FormAlert tone={notice.tone}>{notice.text}</FormAlert> : null}

          {props.lots.length === 0 ? (
            <p className="text-sm text-[#4F5A56]">
              No published lots yet. Finalize and publish a source lot in{" "}
              <Link href={`/org/${props.organizationId}/batches`} className="text-[#143D32] underline">
                Source Lots
              </Link>{" "}
              to run supply-chain audits.
            </p>
          ) : (
            <ul className="divide-y divide-[#EAE4D5]">
              {props.lots.map((lot) => {
                const latest = reports.find((r) => r.batchId === lot.id);
                const busy = runningBatchId === lot.id;
                return (
                  <li key={lot.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                    <div className="min-w-0">
                      <p className="font-medium text-[#202725]">
                        {lot.name}{" "}
                        <span className="font-mono text-xs text-[#4F5A56]">{lot.reference}</span>
                      </p>
                      <p className="text-xs text-[#4F5A56]">
                        {lot.commodity_code} · {formatQuantity(lot.quantity_text)} {lot.quantity_unit} ·{" "}
                        {lot.batch_kind === "transformed" ? "2-to-1 transformation output" : "source lot"} ·{" "}
                        status: {lot.lifecycle_status.replace("_", " ")}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {latest ? (
                        <Badge variant={verdictVariant(latest.verdict)} dot>
                          {latest.verdict.toUpperCase()} ({latest.score}/100)
                        </Badge>
                      ) : null}
                      <Link href={`/p/${lot.id}`} className="text-xs text-[#143D32] underline">
                        Passport
                      </Link>
                      <Button
                        size="sm"
                        variant={latest ? "outline" : "primary"}
                        disabled={runningBatchId !== null}
                        onClick={() => void runAudit(lot.id)}
                      >
                        {busy ? "Auditing…" : latest ? "Re-run audit" : "Run audit"}
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      {reports.length > 0 ? (
        <div className="space-y-4">
          <h2 className="text-lg font-semibold tracking-[-0.02em] text-[#202725]">Audit reports</h2>
          {reports.map((report) => (
            <Card key={report.id}>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <CardTitle className="text-base">
                      {report.batchName}{" "}
                      <span className="font-mono text-xs font-normal text-[#4F5A56]">{report.batchReference}</span>
                    </CardTitle>
                    <CardDescription>{report.summary}</CardDescription>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant="neutral">{report.triggerMode}</Badge>
                    <Badge variant={verdictVariant(report.verdict)} dot>
                      {report.verdict.toUpperCase()} · {report.score}/100
                    </Badge>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <ul className="divide-y divide-[#EAE4D5]">
                  {report.findings.map((finding, idx) => (
                    <li key={`${report.id}-${finding.code}-${idx}`} className="py-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-medium text-[#202725]">{finding.title}</span>
                        <Badge variant={severityVariant(finding.severity)}>{finding.severity}</Badge>
                      </div>
                      <p className="mt-1 text-xs text-[#4F5A56]">{finding.detail}</p>
                      {finding.citations.length > 0 ? (
                        <p className="mt-1 font-mono text-[11px] text-[#66726E]">
                          Citations: {finding.citations.join(" · ")}
                        </p>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          ))}
        </div>
      ) : null}
    </div>
  );
}
