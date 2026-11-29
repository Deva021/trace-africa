import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
    <div className="mx-auto max-w-4xl space-y-6">
      <header className="space-y-2">
        <Link
          href={`/org/${orgId}`}
          className="text-sm font-medium text-[#0d6e52] underline-offset-2 hover:underline"
        >
          ← {organization.name}
        </Link>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-3xl font-bold tracking-tight text-[#102325]">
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
        <CardContent className="space-y-2 text-xs text-[#4a5d5e]">
          <p>
            <strong>Organization lifecycle:</strong>{" "}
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
    </div>
  );
}
