import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
    <div className="mx-auto max-w-4xl space-y-6">
      <header>
        <Link href={`/org/${orgId}/batches/${batchId}`} className="text-sm font-medium text-[#0d6e52] hover:underline">← {lot.name}</Link>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-[#102325]">Corrections · {lot.reference}</h1>
        <p className="mt-1 text-sm text-[#546869]">
          Published lots are permanent. Corrections are appended as numbered versions; the original record and its on-chain
          hash <span className="break-all font-mono text-xs">{lot.record_hash ?? "(not published)"}</span> never change.
        </p>
      </header>
      {flags && flags.length > 0 ? (
        <Card>
          <CardHeader><CardTitle>Review flags from upstream corrections</CardTitle></CardHeader>
          <CardContent><ul className="list-disc pl-5 text-sm text-[#9a3b2e]">{flags.map((f) => <li key={f.id}>{f.reason}</li>)}</ul></CardContent>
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
        <p className="text-sm text-[#546869]">Drafts are edited directly; corrections apply only after publication.</p>
      ) : null}
      <Card>
        <CardHeader><CardTitle>Version history</CardTitle></CardHeader>
        <CardContent>
          {!corrections || corrections.length === 0 ? (
            <p className="text-sm text-[#4a5d5e]">No corrections. Version 0 (the original published record) is current.</p>
          ) : (
            <ul className="divide-y divide-[#eef2ef] text-sm">
              {corrections.map((c) => (
                <li key={c.id} className="py-3">
                  <p className="font-medium">v{c.version} · {formatDateTime(c.created_at)}</p>
                  <pre className="mt-1 overflow-x-auto rounded bg-[#f7f9f8] p-2 text-xs">{JSON.stringify(c.corrections, null, 2)}</pre>
                  <p className="text-[#4a5d5e]">Reason: {c.reason}</p>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
