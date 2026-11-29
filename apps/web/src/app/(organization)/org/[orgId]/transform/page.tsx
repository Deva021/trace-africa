import type { Metadata } from "next";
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
    <div className="mx-auto max-w-5xl space-y-6">
      <header>
        <h1 className="text-3xl font-bold tracking-tight text-[#102325]">Two-input transformation</h1>
        <p className="mt-1 text-sm text-[#546869]">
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
    </div>
  );
}
