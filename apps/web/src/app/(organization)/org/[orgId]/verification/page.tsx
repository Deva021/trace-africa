import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageContainer } from "@/components/layouts/page-container";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Eyebrow } from "@/components/ui/eyebrow";
import { OrgVerificationPanel } from "@/features/administration/components/org-verification-panel";
import { getOrganizationVerificationContext } from "@/features/administration/server/platform-admin";
import { VerificationStatusBadge } from "@/features/organizations/components/badges";
import { hasOrganizationPermission } from "@/features/organizations/permissions";
import { getOrganization, getOrganizationWalletAndSync, requireOrganizationPermission } from "@/features/organizations/server/memberships";
import {
  ORGANIZATION_LIFECYCLE_LABELS,
  ORGANIZATION_VERIFICATION_META,
  toOrganizationVerificationStatus,
} from "@/features/organizations/verification-status";

export const metadata: Metadata = { title: "Organization verification" };

export default async function OrganizationVerificationPage({
  params,
}: {
  params: Promise<{ orgId: string }>;
}) {
  const { orgId } = await params;
  const { role } = await requireOrganizationPermission(
    orgId,
    "workspace.view",
    `/org/${orgId}/verification`,
  );

  const organization = await getOrganization(orgId);
  if (!organization) {
    notFound();
  }

  const [{ history, evidence }, { activeWallet, syncRow }] = await Promise.all([
    getOrganizationVerificationContext(orgId),
    getOrganizationWalletAndSync(orgId),
  ]);
  const verificationStatus = toOrganizationVerificationStatus(
    organization.verification_status,
  );
  const isOwner = hasOrganizationPermission(role, "organization.editIdentity");

  return (
    <PageContainer width="reading">
      <header className="space-y-2 border-b border-[#DDD5C3] pb-6">
        <Link
          href={`/org/${orgId}`}
          className="text-sm font-medium text-[#143D32] underline-offset-4 hover:underline"
        >
          ← {organization.name}
        </Link>
        <div className="pt-1">
          <Eyebrow tone="copper">Identity Review</Eyebrow>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <h1 className="text-3xl font-medium tracking-[-0.03em] text-[#202725]">
            Platform Verification &amp; Evidence
          </h1>
          <VerificationStatusBadge status={verificationStatus} />
        </div>
      </header>

      <Card>
        <CardHeader>
          <CardTitle>{ORGANIZATION_VERIFICATION_META[verificationStatus].label}</CardTitle>
          <CardDescription>
            {ORGANIZATION_VERIFICATION_META[verificationStatus].description}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2 text-xs leading-relaxed text-[#4F5A56]">
          <p>
            <strong className="text-[#202725]">Organization lifecycle:</strong>{" "}
            {ORGANIZATION_LIFECYCLE_LABELS[organization.lifecycle_status]}
          </p>
          <p>
            A platform-verified badge means TraceAfrica reviewed submitted business identity evidence. It does not
            constitute government export licensing or independent certification of physical commodity claims.
          </p>
        </CardContent>
      </Card>

      <OrgVerificationPanel
        organizationId={orgId}
        isOwner={isOwner}
        isActiveOrganization={organization.lifecycle_status === "active"}
        verificationStatus={verificationStatus}
        boundWalletAddress={activeWallet?.wallet_address ?? null}
        isRegisteredOnChain={Boolean(syncRow)}
        history={history}
        evidence={evidence}
      />
    </PageContainer>
  );
}
