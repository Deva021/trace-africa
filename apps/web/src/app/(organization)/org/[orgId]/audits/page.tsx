import type { Metadata } from "next";
import { PageContainer } from "@/components/layouts/page-container";
import { Eyebrow } from "@/components/ui/eyebrow";
import { AuditWorkbench } from "@/features/auditing/components/audit-workbench";
import { listOrganizationAudits } from "@/features/auditing/server/audits";
import { requireOrganizationPermission } from "@/features/organizations/server/memberships";

export const metadata: Metadata = { title: "Supply-chain audits" };

export default async function OrganizationAuditsPage({ params }: { params: Promise<{ orgId: string }> }) {
  const { orgId } = await params;
  await requireOrganizationPermission(orgId, "organization.read", `/org/${orgId}/audits`);
  const { lots, history } = await listOrganizationAudits(orgId);

  return (
    <PageContainer width="wide">
      <header className="space-y-2 border-b border-[#DDD5C3] pb-6">
        <Eyebrow tone="copper">Cryptographic &amp; Provenance Verification</Eyebrow>
        <h1 className="text-3xl font-medium tracking-[-0.03em] text-[#202725]">Supply-chain audits</h1>
        <p className="text-sm leading-relaxed text-[#4F5A56]">
          Rule-based, read-only cryptographic and provenance verification across source lots, 2-to-1 transformations, mass balance,
          and Solana Devnet commitments.
        </p>
      </header>
      <AuditWorkbench organizationId={orgId} lots={lots} initialHistory={history} />
    </PageContainer>
  );
}
