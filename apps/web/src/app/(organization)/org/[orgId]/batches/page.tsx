import type { Metadata } from "next";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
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
    <div className="mx-auto max-w-6xl space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#546869]">{organization?.name}</p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-[#102325]">Source lots</h1>
          <p className="mt-1 max-w-2xl text-sm text-[#4a5d5e]">
            Coffee and mineral lots your organization has declared. Origins, grades and sources are your organization&apos;s
            declarations. Drafts are stored in TraceAfrica only and are not registered on-chain.
          </p>
        </div>
        {canCreate ? (
          <Link href={`/org/${orgId}/batches/new`} className={buttonVariants()}>
            New source lot
          </Link>
        ) : null}
      </header>

      {lots.error ? (
        <FormAlert tone="error">Source lots could not be loaded. Refresh the page to try again.</FormAlert>
      ) : lots.data.length === 0 ? (
        <EmptyState
          title="No source lots yet"
          description={
            canCreate
              ? "Record a coffee or mineral lot with its declared origin, quantity and optional sources, then attach supporting evidence."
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
                  <Link href={`/org/${orgId}/batches/${lot.id}`} className="font-medium text-[#0d6e52] underline-offset-2 hover:underline">
                    {lot.name}
                  </Link>
                  <p className="font-mono text-xs text-[#546869]">{lot.reference}</p>
                </TableCell>
                <TableCell>{COMMODITY_CATALOG[lot.commodity_code as CommodityCategory]?.label ?? lot.commodity_code}</TableCell>
                <TableCell className="whitespace-nowrap text-right font-mono">
                  {formatQuantity(lot.quantity_text)} <span title={QUANTITY_UNIT_LABELS[lot.quantity_unit]}>{lot.quantity_unit}</span>
                </TableCell>
                <TableCell>
                  {countryName(lot.origin_country_code)}
                  {lot.origin_region ? <span className="text-[#546869]"> · {lot.origin_region}</span> : null}
                </TableCell>
                <TableCell>
                  <LotStatusBadge status={lot.lifecycle_status} />
                </TableCell>
                <TableCell className="whitespace-nowrap text-[#546869]">{formatDate(lot.created_at)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
