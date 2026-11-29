import type { Metadata } from "next";
import { PageContainer } from "@/components/layouts/page-container";
import { Eyebrow } from "@/components/ui/eyebrow";
import { listCounterpartyOrganizations } from "@/features/custody/server/custody";
import { listHeldLots } from "@/features/lineage/server/transform";
import { hasOrganizationPermission } from "@/features/organizations/permissions";
import { getOrganization, requireOrganizationPermission } from "@/features/organizations/server/memberships";
import { getBankFeeConfig } from "@/features/payments/server/bank";
import { SalesWorkbench, type SaleRow } from "@/features/sales/components/sales-workbench";
import { listSales } from "@/features/sales/server/sales";
import { getBoundWallet } from "@/lib/solana/bound-wallet";

export const metadata: Metadata = { title: "Sales & payments" };

export default async function SalesPage({ params }: { params: Promise<{ orgId: string }> }) {
  const { orgId } = await params;
  const { role } = await requireOrganizationPermission(orgId, "organization.read", `/org/${orgId}/sales`);
  const [organization, { lots }, sales, counterparties, boundWallet] = await Promise.all([
    getOrganization(orgId),
    listHeldLots(orgId),
    listSales(orgId),
    listCounterpartyOrganizations(orgId),
    getBoundWallet(orgId),
  ]);
  return (
    <PageContainer width="wide">
      <header className="space-y-2 border-b border-[#DDD5C3] pb-6">
        <Eyebrow tone="copper">Dual-Rail Commercial Settlements</Eyebrow>
        <h1 className="text-3xl font-medium tracking-[-0.03em] text-[#202725]">Sales &amp; payments</h1>
        <p className="text-sm leading-relaxed text-[#4F5A56]">
          Fixed-term sales between verified organizations. Commercial custody can complete on chain only after the sale is
          paid, either in Devnet SOL or by a platform bank-payment attestation.
        </p>
      </header>
      <SalesWorkbench
        organizationId={orgId}
        organizationVerified={organization?.verification_status === "verified"}
        lots={lots}
        sales={sales as unknown as SaleRow[]}
        counterparties={counterparties}
        canWrite={hasOrganizationPermission(role, "traceability.draft.edit")}
        boundWallet={boundWallet}
        bankFee={getBankFeeConfig()}
      />
    </PageContainer>
  );
}
