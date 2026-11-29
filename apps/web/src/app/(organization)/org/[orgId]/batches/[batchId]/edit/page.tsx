import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageContainer } from "@/components/layouts/page-container";
import { Card, CardContent } from "@/components/ui/card";
import { Eyebrow } from "@/components/ui/eyebrow";
import { isLotCommodityCode } from "@/features/commodities/catalog";
import { SourceLotForm } from "@/features/commodities/components/source-lot-form";
import { sourceLotToFormValues } from "@/features/commodities/schemas";
import { getSourceLot } from "@/features/commodities/server/lots";
import { buildCountryOptions } from "@/features/organizations/countries";
import { requireOrganizationPermission } from "@/features/organizations/server/memberships";

export const metadata: Metadata = { title: "Edit source lot" };

export default async function EditSourceLotPage({ params }: { params: Promise<{ orgId: string; batchId: string }> }) {
  const { orgId, batchId } = await params;
  await requireOrganizationPermission(orgId, "traceability.draft.edit", `/org/${orgId}/batches/${batchId}/edit`);
  const detail = await getSourceLot(orgId, batchId);
  const commodityCode = detail?.lot.commodity_code;
  if (!detail || detail.lot.lifecycle_status !== "draft" || !isLotCommodityCode(commodityCode)) {
    notFound();
  }
  const { lot, sources } = detail;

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
          <Eyebrow tone="copper">Edit Draft</Eyebrow>
        </div>
        <h1 className="pt-1 text-3xl font-medium tracking-[-0.03em] text-[#202725]">Edit draft lot</h1>
      </header>
      <Card>
        <CardContent className="py-6">
          <SourceLotForm
            mode="edit"
            organizationId={orgId}
            batchId={batchId}
            expectedUpdatedAt={lot.updated_at}
            commodityCode={commodityCode}
            countryOptions={buildCountryOptions()}
            initialValues={sourceLotToFormValues(lot)}
            initialSources={sources.map((source) => ({
              key: source.id,
              id: source.id,
              source_type: source.source_type,
              name: source.name,
              country_code: source.country_code ?? "",
              region: source.region ?? "",
              locality: source.locality ?? "",
              external_reference: source.external_reference ?? "",
              notes: source.notes ?? "",
            }))}
          />
        </CardContent>
      </Card>
    </PageContainer>
  );
}
