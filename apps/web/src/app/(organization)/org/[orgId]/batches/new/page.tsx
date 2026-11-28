import { randomUUID } from "node:crypto";
import type { Metadata } from "next";
import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { SourceLotForm } from "@/features/commodities/components/source-lot-form";
import { buildCountryOptions } from "@/features/organizations/countries";
import { getOrganization, requireOrganizationPermission } from "@/features/organizations/server/memberships";

export const metadata: Metadata = { title: "New source lot" };

export default async function NewSourceLotPage({ params }: { params: Promise<{ orgId: string }> }) {
  const { orgId } = await params;
  // Viewers get the same 404 as non-members.
  await requireOrganizationPermission(orgId, "traceability.draft.create", `/org/${orgId}/batches/new`);
  const organization = await getOrganization(orgId);

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <header>
        <Link href={`/org/${orgId}/batches`} className="text-sm font-medium text-[#0d6e52] underline-offset-2 hover:underline">
          ← Source lots
        </Link>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-[#102325]">New source lot</h1>
        <p className="mt-1 text-sm text-[#4a5d5e]">
          Recorded as a declaration by <strong>{organization?.name}</strong>. Fields marked <span className="text-[#dc2626]">*</span> are
          required.
        </p>
      </header>
      <Card>
        <CardContent className="py-6">
          {/* A fresh id per page load: resubmitting the same form returns the same lot. */}
          <SourceLotForm mode="create" organizationId={orgId} requestId={randomUUID()} countryOptions={buildCountryOptions()} />
        </CardContent>
      </Card>
    </div>
  );
}
