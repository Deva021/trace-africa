import type { Metadata } from "next";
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
    <div className="mx-auto max-w-5xl space-y-6">
      <header>
        <h1 className="text-3xl font-bold tracking-tight text-[#102325]">Custody transfers</h1>
        <p className="mt-1 text-sm text-[#546869]">
          Two-party custody: the sender locks the lot on Solana; the receiver&apos;s authority wallet must sign before custody moves.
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
    </div>
  );
}
