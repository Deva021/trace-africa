import type { Metadata } from "next";
import { PageContainer } from "@/components/layouts/page-container";
import { Eyebrow } from "@/components/ui/eyebrow";
import { TransformWorkbench } from "@/features/lineage/components/transform-workbench";
import { listHeldLots } from "@/features/lineage/server/transform";
import { hasOrganizationPermission } from "@/features/organizations/permissions";
import { requireOrganizationPermission } from "@/features/organizations/server/memberships";
import { getBoundWallet } from "@/lib/solana/bound-wallet";

export const metadata: Metadata = { title: "Transform lots" };

export default async function TransformPage({ params }: { params: Promise<{ orgId: string }> }) {
  const { orgId } = await params;
  const { role } = await requireOrganizationPermission(orgId, "organization.read", `/org/${orgId}/transform`);
  const [{ lots, drafts }, boundWallet] = await Promise.all([listHeldLots(orgId), getBoundWallet(orgId)]);
  return (
    <PageContainer width="wide">
      <header className="space-y-2 border-b border-[#DDD5C3] pb-6">
        <Eyebrow tone="copper">Atomic 2-to-1 Lineage</Eyebrow>
        <h1 className="text-3xl font-medium tracking-[-0.03em] text-[#202725]">Two-input transformation</h1>
        <p className="text-sm leading-relaxed text-[#4F5A56]">
          Combine exactly two registered lots into one new lot (for example, blending or processing). The output&apos;s public
          passport shows both parents.
        </p>
      </header>
      <TransformWorkbench
        organizationId={orgId}
        lots={lots}
        drafts={drafts}
        canWrite={hasOrganizationPermission(role, "traceability.draft.create")}
        boundWallet={boundWallet}
      />
    </PageContainer>
  );
}
