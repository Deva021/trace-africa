import type { Metadata } from "next";
import Link from "next/link";
import { PageContainer } from "@/components/layouts/page-container";
import { buttonVariants } from "@/components/ui/button";
import { Eyebrow } from "@/components/ui/eyebrow";
import { EmptyState } from "@/components/ui/states";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { COMMODITY_CATALOG, type CommodityCategory, QUANTITY_UNIT_LABELS } from "@/features/commodities/catalog";
import { LotStatusBadge } from "@/features/commodities/components/lot-badges";
import { formatQuantity } from "@/features/commodities/schemas";
import { listSourceLots } from "@/features/commodities/server/lots";
import { FormAlert } from "@/features/auth/components/auth-field";
import { countryName } from "@/features/organizations/countries";
import { formatDate } from "@/features/organizations/format";
import { hasOrganizationPermission } from "@/features/organizations/permissions";
import { getOrganization, requireOrganizationPermission } from "@/features/organizations/server/memberships";

export const metadata: Metadata = { title: "Source lots" };

export default async function SourceLotsPage({ params }: { params: Promise<{ orgId: string }> }) {
  const { orgId } = await params;
  const { role } = await requireOrganizationPermission(orgId, "organization.read", `/org/${orgId}/batches`);
  const [organization, lots] = await Promise.all([getOrganization(orgId), listSourceLots(orgId)]);
  const canCreate = hasOrganizationPermission(role, "traceability.draft.create");

  return (
    <PageContainer width="wide">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[#DDD5C3] pb-6">
        <div className="space-y-2">
          <Eyebrow tone="copper">{organization?.name ?? "Organization"}</Eyebrow>
          <h1 className="text-3xl font-medium tracking-[-0.03em] text-[#202725]">Source lots</h1>
          <p className="max-w-2xl text-sm leading-relaxed text-[#4F5A56]">
            Coffee and mineral lots your organization has declared. Origins, grades, and sources are your organization&apos;s
            declarations. Drafts are stored in TraceAfrica only until registered on-chain.
          </p>
        </div>
        {canCreate ? (
          <Link href={`/org/${orgId}/batches/new`} className={buttonVariants({ size: "sm" })}>
            + New source lot
          </Link>
        ) : null}
      </header>

      {lots.error ? (
        <FormAlert tone="error">Source lots could not be loaded. Refresh the page to try again.</FormAlert>
      ) : lots.data.length === 0 ? (
        <EmptyState
          badge="Ready"
          title="No source lots yet"
          description={
            canCreate
              ? "Record a coffee or mineral lot with its declared origin, quantity, and optional sources, then attach supporting evidence."
              : "Owners and Editors of this organization can record source lots. You have read-only access."
          }
          action={
            canCreate ? (
              <Link href={`/org/${orgId}/batches/new`} className={buttonVariants({ size: "sm" })}>
                Create the first lot
              </Link>
            ) : undefined
          }
        />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Lot</TableHead>
              <TableHead>Commodity</TableHead>
              <TableHead className="text-right">Quantity</TableHead>
              <TableHead>Declared origin</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Created</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {lots.data.map((lot) => (
              <TableRow key={lot.id}>
                <TableCell>
                  <Link
                    href={`/org/${orgId}/batches/${lot.id}`}
                    className="font-medium text-[#143D32] underline-offset-4 hover:underline"
                  >
                    {lot.name}
                  </Link>
                  <p className="font-mono text-xs text-[#66726E]">{lot.reference}</p>
                </TableCell>
                <TableCell>{COMMODITY_CATALOG[lot.commodity_code as CommodityCategory]?.label ?? lot.commodity_code}</TableCell>
                <TableCell className="whitespace-nowrap text-right font-mono">
                  {formatQuantity(lot.quantity_text)}{" "}
                  <span title={QUANTITY_UNIT_LABELS[lot.quantity_unit]}>{lot.quantity_unit}</span>
                </TableCell>
                <TableCell>
                  {countryName(lot.origin_country_code)}
                  {lot.origin_region ? <span className="text-[#4F5A56]"> · {lot.origin_region}</span> : null}
                </TableCell>
                <TableCell>
                  <LotStatusBadge status={lot.lifecycle_status} />
                </TableCell>
                <TableCell className="whitespace-nowrap text-xs text-[#66726E]">{formatDate(lot.created_at)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </PageContainer>
  );
}
