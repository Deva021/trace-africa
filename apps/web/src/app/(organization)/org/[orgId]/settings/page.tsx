import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { VerificationStatusBadge } from "@/features/organizations/components/badges";
import { OrganizationProfileForm } from "@/features/organizations/components/organization-profile-form";
import { WalletBindingPanel } from "@/features/organizations/components/wallet-binding-panel";
import { buildCountryOptions } from "@/features/organizations/countries";
import { getOrganization, requireOrganizationPermission } from "@/features/organizations/server/memberships";
import { toOrganizationVerificationStatus } from "@/features/organizations/verification-status";
import { getOrganizationPda } from "@/lib/solana/pda";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Organization profile" };

export default async function OrganizationSettingsPage({ params }: { params: Promise<{ orgId: string }> }) {
  const { orgId } = await params;
  await requireOrganizationPermission(orgId, "organization.editIdentity", `/org/${orgId}/settings`);
  const organization = await getOrganization(orgId);
  if (!organization) {
    notFound();
  }

  const supabase = await createSupabaseServerClient();
  const { data: walletRow } = await supabase
    .from("organization_wallets")
    .select("id, wallet_address, cluster, authority_status, verified_at")
    .eq("organization_id", orgId)
    .eq("authority_status", "active")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  const { address: organizationPda } = getOrganizationPda(orgId);

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <header>
        <Link href={`/org/${orgId}`} className="text-sm font-medium text-[#0d6e52] underline-offset-2 hover:underline">
          ← {organization.name}
        </Link>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-[#102325]">Organization profile</h1>
      </header>
      <Card>
        <CardHeader>
          <CardTitle>Identity details</CardTitle>
          <CardDescription>
            Owners can edit these fields. Verification status is set only by TraceAfrica platform review and does not
            change when you edit the profile.
          </CardDescription>
          <div className="pt-1">
            <VerificationStatusBadge status={toOrganizationVerificationStatus(organization.verification_status)} />
          </div>
        </CardHeader>
        <CardContent>
          <OrganizationProfileForm
            mode="edit"
            organizationId={orgId}
            countryOptions={buildCountryOptions()}
            initialValues={{
              name: organization.name,
              legalName: organization.legal_name ?? "",
              countryCode: organization.country_code ?? "",
              registrationNumber: organization.registration_number ?? "",
            }}
          />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Solana signing wallet</CardTitle>
          <CardDescription>
            Bind a designated Solana wallet by proving Ed25519 ownership. Only this active wallet can sign
            on-chain traceability actions for your organization.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <WalletBindingPanel
            organizationId={orgId}
            organizationPda={organizationPda}
            activeWallet={
              walletRow
                ? {
                    id: walletRow.id,
                    walletAddress: walletRow.wallet_address,
                    cluster: walletRow.cluster,
                    authorityStatus: walletRow.authority_status,
                    verifiedAt: walletRow.verified_at,
                  }
                : null
            }
          />
        </CardContent>
      </Card>
    </div>
  );
}
