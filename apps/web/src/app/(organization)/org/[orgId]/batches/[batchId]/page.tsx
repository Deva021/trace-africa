import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageContainer } from "@/components/layouts/page-container";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FormAlert } from "@/features/auth/components/auth-field";
import {
  COFFEE_FORM_LABELS,
  COFFEE_PROCESSING_LABELS,
  COFFEE_SPECIES_LABELS,
  COMMODITY_CATALOG,
  EVIDENCE_DOCUMENT_TYPE_LABELS,
  MINERAL_FORM_LABELS,
  QUANTITY_UNIT_LABELS,
  SOURCE_TYPE_LABELS,
  type CommodityCategory,
} from "@/features/commodities/catalog";
import { DeleteEvidenceButton } from "@/features/commodities/components/delete-evidence-button";
import { EvidenceUploadForm } from "@/features/commodities/components/evidence-upload-form";
import { DeclaredBadge, LotStatusBadge } from "@/features/commodities/components/lot-badges";
import { formatFileSize } from "@/features/commodities/evidence";
import { formatQuantity } from "@/features/commodities/schemas";
import { getSourceLot } from "@/features/commodities/server/lots";
import { PublishBatchPanel } from "@/features/batches/components/publish-batch-panel";
import { getBatchCommitmentContext } from "@/features/batches/server/batch-registration";
import { countryName } from "@/features/organizations/countries";
import { formatDate, formatDateTime } from "@/features/organizations/format";
import { hasOrganizationPermission } from "@/features/organizations/permissions";
import { getOrganization, requireOrganizationPermission } from "@/features/organizations/server/memberships";

export const metadata: Metadata = { title: "Source lot" };

type Props = {
  params: Promise<{ orgId: string; batchId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <>
      <dt className="text-[#4F5A56]">{label}</dt>
      <dd className="break-words text-[#202725]">{children}</dd>
    </>
  );
}

function label<T extends string>(labels: Record<T, string>, value: unknown): string | null {
  return typeof value === "string" && value in labels ? labels[value as T] : null;
}

export default async function SourceLotPage({ params, searchParams }: Props) {
  const { orgId, batchId } = await params;
  const { role } = await requireOrganizationPermission(orgId, "organization.read", `/org/${orgId}/batches/${batchId}`);
  const query = await searchParams;
  const [organization, detail, commitmentCtx] = await Promise.all([
    getOrganization(orgId),
    getSourceLot(orgId, batchId),
    getBatchCommitmentContext(orgId, batchId),
  ]);
  if (!detail || !organization || !commitmentCtx) {
    notFound();
  }
  const { lot, sources, evidence } = detail;
  const hasPendingChainOp = commitmentCtx.operations.some(
    (op) => op.status === "submitted" || op.status === "finalized" || op.status === "unresolved",
  );
  const canEdit =
    hasOrganizationPermission(role, "traceability.draft.edit") &&
    lot.lifecycle_status === "draft" &&
    !hasPendingChainOp;
  const canPublish = hasOrganizationPermission(role, "traceability.draft.edit");
  const details = (lot.details ?? {}) as Record<string, unknown>;
  const assay = (details.assay ?? null) as Record<string, string> | null;
  const commodity = COMMODITY_CATALOG[lot.commodity_code as CommodityCategory];

  return (
    <PageContainer width="wide">
      {query.created === "1" ? <FormAlert tone="success">Draft lot saved. You can attach supporting evidence below.</FormAlert> : null}
      {query.saved === "1" ? <FormAlert tone="success">Changes saved.</FormAlert> : null}
      {query.sourcesNotRemoved === "1" ? (
        <FormAlert tone="error">The lot was saved, but some removed declared sources could not be deleted. Remove them again.</FormAlert>
      ) : null}
      {organization.verification_status !== "verified" ? (
        <FormAlert tone="info">
          <strong>Organization not yet verified for commercial sales:</strong> You can finalize and publish source lots on
          Solana Devnet now, but this organization must complete platform verification in{" "}
          <Link href={`/org/${orgId}/verification`} className="font-medium underline">
            Verification &amp; Evidence
          </Link>{" "}
          before any lot can enter a commercial sale.
        </FormAlert>
      ) : null}

      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-[#DDD5C3] pb-6">
        <div className="min-w-0">
          <Link href={`/org/${orgId}/batches`} className="text-sm font-medium text-[#143D32] underline-offset-4 hover:underline">
            ← Source lots
          </Link>
          <h1 className="mt-2 break-words text-3xl font-medium tracking-[-0.03em] text-[#202725]">{lot.name}</h1>
          <p className="mt-1 font-mono text-sm text-[#4F5A56]">{lot.reference}</p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <LotStatusBadge status={lot.lifecycle_status} />
            <DeclaredBadge label={`Declared by ${organization.name}`} />
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {canEdit ? (
            <Link href={`/org/${orgId}/batches/${batchId}/edit`} className={buttonVariants({ variant: "outline", size: "sm" })}>
              Edit draft
            </Link>
          ) : null}
          {lot.lifecycle_status !== "draft" ? (
            <Link href={`/p/${lot.id}`} target="_blank" className={buttonVariants({ variant: "outline", size: "sm" })}>
              Public passport ↗
            </Link>
          ) : null}
          {lot.lifecycle_status === "available" && canPublish && organization.verification_status === "verified" ? (
            <Link href={`/org/${orgId}/sales`} className={buttonVariants({ size: "sm" })}>
              Sell this lot
            </Link>
          ) : null}
        </div>
      </header>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Lot</CardTitle>
            <CardDescription>Owned by {organization.name}. Recorded {formatDateTime(lot.created_at)}.</CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-1 gap-x-4 gap-y-3 text-sm sm:grid-cols-[minmax(0,10rem)_1fr]">
              <Detail label="Commodity">{commodity?.label ?? lot.commodity_code}</Detail>
              <Detail label="Quantity">
                <span className="font-mono">{formatQuantity(lot.quantity_text)}</span> {QUANTITY_UNIT_LABELS[lot.quantity_unit]}
              </Detail>
              <Detail label="Lot ID">
                <span className="font-mono text-xs">{lot.id}</span>
              </Detail>
              {lot.notes ? <Detail label="Notes">{lot.notes}</Detail> : null}
            </dl>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Declared origin</CardTitle>
            <CardDescription>Stated by {organization.name}; not independently verified.</CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-1 gap-x-4 gap-y-3 text-sm sm:grid-cols-[minmax(0,10rem)_1fr]">
              <Detail label="Country">{countryName(lot.origin_country_code)}</Detail>
              <Detail label="Region">{lot.origin_region ?? "Not declared"}</Detail>
              <Detail label="Locality">{lot.origin_locality ?? "Not declared"}</Detail>
              <Detail label={lot.commodity_code === "coffee" ? "Harvest period" : "Extraction / collection"}>
                {lot.production_period_start || lot.production_period_end
                  ? `${lot.production_period_start ? formatDate(lot.production_period_start) : "?"} – ${lot.production_period_end ? formatDate(lot.production_period_end) : "?"}`
                  : "Not declared"}
              </Detail>
            </dl>
          </CardContent>
        </Card>
      </div>

      {lot.batch_kind === "transformed" && lot.lifecycle_status === "draft" ? (
        <FormAlert tone="info">
          This lot is the output of combining two lots. Publish it from{" "}
          <Link href={`/org/${orgId}/transform`} className="font-medium underline">
            Combine two lots
          </Link>
          : one signature consumes both inputs and creates this lot on Solana together.
        </FormAlert>
      ) : (
        <PublishBatchPanel
          organizationId={orgId}
          batchId={lot.id}
          batchName={lot.name}
          batchReference={lot.reference}
          quantityText={lot.quantity_text}
          quantityUnit={lot.quantity_unit}
          quantityScaled={commitmentCtx.commitment.quantityScaled.toString()}
          lifecycleStatus={lot.lifecycle_status}
          canPublish={canPublish}
          boundWalletAddress={commitmentCtx.activeWallet?.wallet_address ?? null}
          computedRecordHashHex={commitmentCtx.commitment.digestHex}
          storedRecordHashHex={commitmentCtx.lot.record_hash}
          storedHashMatchesCanonical={commitmentCtx.storedHashMatchesCanonical}
          derivedBatchPda={commitmentCtx.derivedBatchPda}
          derivedOrgPda={commitmentCtx.derivedOrgPda}
          chainTxSignature={commitmentCtx.lot.chain_tx_signature}
          chainRegisteredAt={commitmentCtx.lot.chain_registered_at}
          operations={commitmentCtx.operations}
        />
      )}

      <Card>
        <CardHeader>
          <CardTitle>{lot.commodity_code === "coffee" ? "Coffee details" : "Mineral details"}</CardTitle>
          <CardDescription>Values entered by the organization. Grades, certifications, assays and licenses are claims until independently reviewed.</CardDescription>
        </CardHeader>
        <CardContent>
          <dl className="grid grid-cols-1 gap-x-4 gap-y-3 text-sm sm:grid-cols-[minmax(0,12rem)_1fr]">
            {lot.commodity_code === "coffee" ? (
              <>
                <Detail label="Form">{label(COFFEE_FORM_LABELS, details.coffee_form) ?? "—"}</Detail>
                <Detail label="Processing">{label(COFFEE_PROCESSING_LABELS, details.processing_method) ?? "—"}</Detail>
                <Detail label="Harvest year">{String(details.harvest_year ?? "—")}</Detail>
                <Detail label="Species">{label(COFFEE_SPECIES_LABELS, details.species) ?? "Not declared"}</Detail>
                <Detail label="Variety">{typeof details.variety === "string" ? details.variety : "Not declared"}</Detail>
                <Detail label="Quality grade (declared)">{typeof details.quality_grade === "string" ? details.quality_grade : "Not declared"}</Detail>
                <Detail label="Altitude">
                  {details.altitude_min_m !== undefined || details.altitude_max_m !== undefined
                    ? `${details.altitude_min_m ?? "?"}–${details.altitude_max_m ?? "?"} m`
                    : "Not declared"}
                </Detail>
                <Detail label="Certifications (declared)">
                  {Array.isArray(details.certifications) ? details.certifications.join(", ") : "None declared"}
                </Detail>
                {typeof details.processing_notes === "string" ? <Detail label="Processing notes">{details.processing_notes}</Detail> : null}
              </>
            ) : (
              <>
                <Detail label="Mineral / material">{String(details.mineral_type ?? "—")}</Detail>
                <Detail label="Physical form">{label(MINERAL_FORM_LABELS, details.physical_form) ?? "—"}</Detail>
                <Detail label="Grade / purity (declared)">{typeof details.grade_or_purity === "string" ? details.grade_or_purity : "Not declared"}</Detail>
                <Detail label="License reference (declared)">{typeof details.license_reference === "string" ? details.license_reference : "Not declared"}</Detail>
                <Detail label="Assay (declared)">
                  {assay
                    ? [assay.laboratory, assay.report_reference, assay.assay_date ? formatDate(assay.assay_date) : null, assay.result_summary].filter(Boolean).join(" · ")
                    : "Not declared"}
                </Detail>
                {typeof details.handling_notes === "string" ? <Detail label="Handling notes">{details.handling_notes}</Detail> : null}
              </>
            )}
          </dl>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Declared sources</CardTitle>
          <CardDescription>Sources named by {organization.name}. Naming a source is a claim; it is not verification.</CardDescription>
        </CardHeader>
        <CardContent>
          {sources.length === 0 ? (
            <p className="text-sm text-[#4F5A56]">No source declared. The organization has not named a specific source for this lot.</p>
          ) : (
            <ul className="divide-y divide-[#EAE4D5]">
              {sources.map((source) => (
                <li key={source.id} className="py-3 text-sm">
                  <p className="font-medium text-[#202725]">
                    {source.name} <span className="font-normal text-[#4F5A56]">· {SOURCE_TYPE_LABELS[source.source_type]}</span>
                  </p>
                  <p className="text-[#4F5A56]">
                    {[countryName(source.country_code), source.region, source.locality].filter(Boolean).join(" · ") || "Location not declared"}
                    {source.external_reference ? <span className="font-mono"> · {source.external_reference}</span> : null}
                  </p>
                  {source.notes ? <p className="mt-1 text-[#4F5A56]">{source.notes}</p> : null}
                  <p className="mt-1 text-xs text-[#4F5A56]">
                    Declared {formatDate(source.created_at)} · {evidence.filter((item) => item.source_declaration_id === source.id).length} supporting file(s)
                  </p>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Evidence</CardTitle>
          <CardDescription>
            Private files uploaded by {organization.name}, visible only to its members. Uploaded evidence supports a claim but
            has not been independently reviewed.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {evidence.length === 0 ? (
            <p className="text-sm text-[#4F5A56]">No evidence attached.</p>
          ) : (
            <ul className="divide-y divide-[#EAE4D5]">
              {evidence.map((item) => (
                <li key={item.id} className="flex flex-wrap items-start justify-between gap-3 py-3 text-sm">
                  <div className="min-w-0">
                    <a
                      href={`/org/${orgId}/batches/${batchId}/evidence/${item.id}`}
                      className="break-all font-medium text-[#143D32] underline-offset-2 hover:underline"
                      rel="noreferrer"
                    >
                      {item.original_filename}
                    </a>
                    <p className="text-xs text-[#4F5A56]">
                      {EVIDENCE_DOCUMENT_TYPE_LABELS[item.document_type]} · {formatFileSize(item.size_bytes)} · uploaded {formatDateTime(item.created_at)}
                      {item.source_declaration_id ? ` · for ${sources.find((source) => source.id === item.source_declaration_id)?.name ?? "a declared source"}` : ""}
                    </p>
                    {item.description ? <p className="mt-1 text-[#4F5A56]">{item.description}</p> : null}
                  </div>
                  {canEdit ? <DeleteEvidenceButton organizationId={orgId} evidenceId={item.id} filename={item.original_filename} /> : null}
                </li>
              ))}
            </ul>
          )}
          {canEdit ? (
            <div className="border-t border-[#EAE4D5] pt-5">
              <h3 className="mb-3 text-sm font-semibold text-[#202725]">Attach evidence</h3>
              <EvidenceUploadForm organizationId={orgId} batchId={batchId} sources={sources.map((source) => ({ id: source.id, name: source.name }))} />
            </div>
          ) : hasOrganizationPermission(role, "traceability.draft.edit") ? null : (
            <p className="text-xs text-[#4F5A56]">Viewers can download evidence but cannot add or remove it.</p>
          )}
        </CardContent>
      </Card>
    </PageContainer>
  );
}
