import type { Metadata } from "next";
import { AuditWorkbench } from "@/features/auditing/components/audit-workbench";
import { listOrganizationAudits } from "@/features/auditing/server/audits";
import { requireOrganizationPermission } from "@/features/organizations/server/memberships";

export const metadata: Metadata = { title: "Supply-chain audits" };

export default async function OrganizationAuditsPage({ params }: { params: Promise<{ orgId: string }> }) {
  const { orgId } = await params;
  await requireOrganizationPermission(orgId, "organization.read", `/org/${orgId}/audits`);
  const { lots, history } = await listOrganizationAudits(orgId);

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <header>
        <h1 className="text-3xl font-bold tracking-tight text-[#102325]">Supply-chain audits</h1>
        <p className="mt-1 text-sm text-[#546869]">
          Rule-based, read-only cryptographic and provenance verification across source lots, 2-to-1 transformations, mass balance,
          and Solana Devnet commitments.
        </p>
      </header>
      <AuditWorkbench organizationId={orgId} lots={lots} initialHistory={history} />
    </div>
  );
}
