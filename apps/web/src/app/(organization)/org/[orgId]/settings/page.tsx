import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageContainer } from "@/components/layouts/page-container";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Eyebrow } from "@/components/ui/eyebrow";
import { VerificationStatusBadge } from "@/features/organizations/components/badges";
import { OrganizationProfileForm } from "@/features/organizations/components/organization-profile-form";
import { WalletBindingPanel, type OnChainSummary } from "@/features/organizations/components/wallet-binding-panel";
import { buildCountryOptions } from "@/features/organizations/countries";
import { getOrganization, requireOrganizationPermission } from "@/features/organizations/server/memberships";
import { toOrganizationVerificationStatus } from "@/features/organizations/verification-status";
import { PROGRAM_ID } from "@/lib/solana/config";
import { organizationPda } from "@/lib/solana/pda";
import { mapOffChainToOnChainVerificationStatus } from "@/lib/solana/wallet-authority";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const ONCHAIN_STATUS_LABELS = [
  "Self-registered on chain",
  "Pending review on chain",
  "Verified on chain",
  "Rejected on chain",
  "Revoked on chain",
];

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

  const { data: syncRow } = await supabase
    .from("organization_onchain_syncs")
    .select("authority_wallet, onchain_verification_status, onchain_is_active, last_tx_signature, reconciled_at, program_id")
    .eq("organization_id", orgId)
    .eq("cluster", "devnet")
    .maybeSingle();

  // Only trust sync rows recorded for the currently deployed program.
  const onChain: OnChainSummary | null =
    syncRow && syncRow.program_id === PROGRAM_ID.toBase58()
      ? {
          authority: syncRow.authority_wallet,
          verificationLabel: ONCHAIN_STATUS_LABELS[syncRow.onchain_verification_status] ?? "Unknown status",
          isActive: syncRow.onchain_is_active,
          lastSignature: syncRow.last_tx_signature,
          reconciledAt: syncRow.reconciled_at,
          authorityMatches: syncRow.authority_wallet === walletRow?.wallet_address,
          statusMatches:
            syncRow.onchain_verification_status ===
            mapOffChainToOnChainVerificationStatus(organization.verification_status),
        }
      : null;

  return (
    <PageContainer width="narrow">
      <header className="space-y-2 border-b border-[#DDD5C3] pb-6">
        <Link
          href={`/org/${orgId}`}
          className="text-sm font-medium text-[#143D32] underline-offset-4 hover:underline"
        >
          ← {organization.name}
        </Link>
        <div className="pt-1">
          <Eyebrow tone="copper">Identity &amp; Wallet Authority</Eyebrow>
        </div>
        <h1 className="pt-1 text-3xl font-medium tracking-[-0.03em] text-[#202725]">Organization profile</h1>
      </header>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle>Identity details</CardTitle>
            <VerificationStatusBadge status={toOrganizationVerificationStatus(organization.verification_status)} />
          </div>
          <CardDescription>
            Owners can edit these fields. Verification status is set only by TraceAfrica platform review and does not
            change when you edit the profile.
          </CardDescription>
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
            Connect your organization&apos;s wallet and sign a one-time message to prove you control it, then
            register the organization on Solana with that wallet. The program only accepts this wallet&apos;s
            signature for your organization.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <WalletBindingPanel
            organizationId={orgId}
            organizationPda={organizationPda(orgId, PROGRAM_ID).toBase58()}
            activeWallet={
              walletRow ? { id: walletRow.id, walletAddress: walletRow.wallet_address, cluster: walletRow.cluster } : null
            }
            onChain={onChain}
          />
        </CardContent>
      </Card>
    </PageContainer>
  );
}
