import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageContainer } from "@/components/layouts/page-container";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Eyebrow } from "@/components/ui/eyebrow";
import { CorrectionForm } from "@/features/batches/corrections/correction-form";
import { formatDateTime } from "@/features/organizations/format";
import { hasOrganizationPermission } from "@/features/organizations/permissions";
import { requireOrganizationPermission } from "@/features/organizations/server/memberships";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Lot corrections" };

export default async function CorrectionsPage({ params }: { params: Promise<{ orgId: string; batchId: string }> }) {
  const { orgId, batchId } = await params;
  const { role } = await requireOrganizationPermission(orgId, "organization.read", `/org/${orgId}/batches/${batchId}/corrections`);
  const supabase = await createSupabaseServerClient();
  const [{ data: lot }, { data: corrections }, { data: flags }] = await Promise.all([
    supabase.from("batches").select("id, name, reference, lifecycle_status, record_hash, organization_id").eq("id", batchId).eq("organization_id", orgId).maybeSingle(),
    supabase.from("batch_corrections").select("*").eq("batch_id", batchId).order("version", { ascending: false }),
    supabase.from("batch_review_flags").select("*").eq("batch_id", batchId).order("created_at", { ascending: false }),
  ]);
  if (!lot) notFound();
  const canWrite = hasOrganizationPermission(role, "traceability.draft.edit") && lot.lifecycle_status !== "draft";
  return (
    <PageContainer width="reading">
      <header className="space-y-2 border-b border-[#DDD5C3] pb-6">
        <Link
          href={`/org/${orgId}/batches/${batchId}`}
          className="text-sm font-medium text-[#143D32] underline-offset-4 hover:underline"
        >
          ← {lot.name}
        </Link>
        <div className="pt-1">
          <Eyebrow tone="copper">Append-Only Revisions</Eyebrow>
        </div>
        <h1 className="pt-1 text-3xl font-medium tracking-[-0.03em] text-[#202725]">
          Corrections · <span className="font-mono">{lot.reference}</span>
        </h1>
        <p className="text-sm leading-relaxed text-[#4F5A56]">
          Published lots are permanent. Corrections are appended as numbered versions; the original record and its on-chain
          hash <span className="break-all font-mono text-xs text-[#202725]">{lot.record_hash ?? "(not published)"}</span> never change.
        </p>
      </header>
      {flags && flags.length > 0 ? (
        <Card>
          <CardHeader><CardTitle>Review flags from upstream corrections</CardTitle></CardHeader>
          <CardContent>
            <ul className="list-disc pl-5 text-sm text-[#B91C1C]">
              {flags.map((f) => <li key={f.id}>{f.reason}</li>)}
            </ul>
          </CardContent>
        </Card>
      ) : null}
      {canWrite ? (
        <Card>
          <CardHeader>
            <CardTitle>Append a correction</CardTitle>
            <CardDescription>Every lot made from this one is flagged for review automatically.</CardDescription>
          </CardHeader>
          <CardContent><CorrectionForm organizationId={orgId} batchId={batchId} /></CardContent>
        </Card>
      ) : lot.lifecycle_status === "draft" ? (
        <p className="text-sm text-[#4F5A56]">Drafts are edited directly; corrections apply only after publication.</p>
      ) : null}
      <Card>
        <CardHeader><CardTitle>Version history</CardTitle></CardHeader>
        <CardContent>
          {!corrections || corrections.length === 0 ? (
            <p className="text-sm text-[#4F5A56]">No corrections. Version 0 (the original published record) is current.</p>
          ) : (
            <ul className="divide-y divide-[#EAE4D5] text-sm">
              {corrections.map((c) => (
                <li key={c.id} className="py-3.5">
                  <p className="font-medium text-[#202725]">v{c.version} · {formatDateTime(c.created_at)}</p>
                  <pre className="mt-2 overflow-x-auto rounded-lg border border-[#EAE4D5] bg-[#F7F3E9] p-3 font-mono text-xs text-[#202725]">
                    {JSON.stringify(c.corrections, null, 2)}
                  </pre>
                  <p className="mt-2 text-[#4F5A56]">Reason: {c.reason}</p>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </PageContainer>
  );
}
