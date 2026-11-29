import { randomUUID } from "node:crypto";
import type { Metadata } from "next";
import Link from "next/link";
import { PageContainer } from "@/components/layouts/page-container";
import { Card, CardContent } from "@/components/ui/card";
import { Eyebrow } from "@/components/ui/eyebrow";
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
    <PageContainer width="reading">
      <header className="space-y-2 border-b border-[#DDD5C3] pb-6">
        <Link
          href={`/org/${orgId}/batches`}
          className="text-sm font-medium text-[#143D32] underline-offset-4 hover:underline"
        >
          ← Source lots
        </Link>
        <div className="pt-1">
          <Eyebrow tone="copper">New Draft</Eyebrow>
        </div>
        <h1 className="pt-1 text-3xl font-medium tracking-[-0.03em] text-[#202725]">New source lot</h1>
        <p className="text-sm text-[#4F5A56]">
          Recorded as a declaration by <strong className="text-[#202725]">{organization?.name}</strong>. Fields marked{" "}
          <span className="text-[#B91C1C]">*</span> are required.
        </p>
      </header>
      <Card>
        <CardContent className="py-6">
          {/* A fresh id per page load: resubmitting the same form returns the same lot. */}
          <SourceLotForm mode="create" organizationId={orgId} requestId={randomUUID()} countryOptions={buildCountryOptions()} />
        </CardContent>
      </Card>
    </PageContainer>
  );
}
