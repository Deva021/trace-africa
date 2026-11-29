import type { Metadata } from "next";
import { PageContainer } from "@/components/layouts/page-container";
import { Eyebrow } from "@/components/ui/eyebrow";
import { CustodyWorkbench, type TransferRow } from "@/features/custody/components/custody-workbench";
import { listCounterpartyOrganizations, listTransfers } from "@/features/custody/server/custody";
import { listHeldLots } from "@/features/lineage/server/transform";
import { hasOrganizationPermission } from "@/features/organizations/permissions";
import { requireOrganizationPermission } from "@/features/organizations/server/memberships";
import { getBoundWallet } from "@/lib/solana/bound-wallet";

export const metadata: Metadata = { title: "Custody transfers" };

export default async function TransfersPage({ params }: { params: Promise<{ orgId: string }> }) {
  const { orgId } = await params;
  const { role } = await requireOrganizationPermission(orgId, "organization.read", `/org/${orgId}/transfers`);
  const [{ lots }, transfers, counterparties, boundWallet] = await Promise.all([
    listHeldLots(orgId),
    listTransfers(orgId),
    listCounterpartyOrganizations(orgId),
    getBoundWallet(orgId),
  ]);
  return (
    <PageContainer width="wide">
      <header className="space-y-2 border-b border-[#DDD5C3] pb-6">
        <Eyebrow tone="copper">Hand over lots</Eyebrow>
        <h1 className="text-3xl font-medium tracking-[-0.03em] text-[#202725]">Custody transfers</h1>
        <p className="text-sm leading-relaxed text-[#4F5A56]">
          Give a lot to a partner without a sale (for example to a processor or warehouse). The lot moves only after the
          receiving organization accepts it with its wallet.
        </p>
      </header>
      <CustodyWorkbench
        organizationId={orgId}
        lots={lots.filter((l) => l.lifecycle_status !== "consumed")}
        transfers={transfers as unknown as TransferRow[]}
        counterparties={counterparties}
        canWrite={hasOrganizationPermission(role, "traceability.draft.edit")}
        boundWallet={boundWallet}
      />
    </PageContainer>
  );
}
