import type { Metadata } from "next";
import Link from "next/link";
import { PageContainer } from "@/components/layouts/page-container";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { AdminChainPanel } from "@/features/administration/components/admin-chain-panel";
import { PROGRAM_ID } from "@/lib/solana/config";
import { AdminDecisionPanel } from "@/features/administration/components/admin-decision-panel";
import {
  AdminAuditActionBadge,
  EvidenceDocumentList,
  VerificationRequestBadge,
} from "@/features/administration/components/verification-badges";
import { getAdminOrganizationDetail } from "@/features/administration/server/platform-admin";
import { VerificationStatusBadge } from "@/features/organizations/components/badges";
import { countryName } from "@/features/organizations/countries";
import { formatDate } from "@/features/organizations/format";
import {
  ORGANIZATION_LIFECYCLE_LABELS,
  ORGANIZATION_VERIFICATION_META,
  toOrganizationVerificationStatus,
} from "@/features/organizations/verification-status";

export const metadata: Metadata = { title: "Review Organization" };

export default async function AdminOrganizationDetailPage({
  params,
}: {
  params: Promise<{ orgId: string }>;
}) {
  const { orgId } = await params;
  const {
    organization,
    history,
    openRequest,
    evidence,
    members,
    wallets,
    auditLogs,
    hasConflictOfInterest,
    onChainSync,
  } = await getAdminOrganizationDetail(orgId);
  const activeWallet = wallets.find((w) => w.authority_status === "active" && w.cluster === "devnet") ?? null;

  const verificationStatus = toOrganizationVerificationStatus(
    organization.verification_status,
  );
  const activeMembersCount = members.filter((m) => m.status === "active").length;

  return (
    <PageContainer width="wide">
      <header className="space-y-2 border-b border-[#DDD5C3] pb-6">
        <Link
          href="/admin/organizations"
          className="text-sm font-medium text-[#143D32] underline-offset-4 hover:underline"
        >
          ← Back to Verification Queue
        </Link>
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div>
            <h1 className="text-3xl font-medium tracking-[-0.03em] text-[#202725]">
              {organization.name}
            </h1>
            <p className="mt-1 text-xs text-[#4F5A56]">
              Organization ID: <span className="font-mono">{organization.id}</span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <VerificationStatusBadge status={verificationStatus} />
            <Badge
              variant={
                organization.lifecycle_status === "active" ? "neutral" : "danger"
              }
            >
              {ORGANIZATION_LIFECYCLE_LABELS[organization.lifecycle_status]}
            </Badge>
          </div>
        </div>
      </header>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Submitted Identity &amp; Authority Context</CardTitle>
            <CardDescription>
              {ORGANIZATION_VERIFICATION_META[verificationStatus].description}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-1 gap-x-4 gap-y-3 text-sm sm:grid-cols-[minmax(0,11rem)_1fr]">
              <dt className="text-[#4F5A56]">Legal name</dt>
              <dd className="font-medium text-[#202725]">
                {organization.legal_name ?? "Not provided"}
              </dd>
              <dt className="text-[#4F5A56]">Country</dt>
              <dd className="text-[#202725]">
                {countryName(organization.country_code) ?? "Not provided"}
              </dd>
              <dt className="text-[#4F5A56]">Registration no.</dt>
              <dd className="font-mono text-xs text-[#202725]">
                {organization.registration_number ?? "Not provided"}
              </dd>
              <dt className="text-[#4F5A56]">Active members</dt>
              <dd className="font-mono tabular-nums text-[#202725]">{activeMembersCount}</dd>
              <dt className="text-[#4F5A56]">Verified at</dt>
              <dd className="text-[#202725]">
                {organization.verified_at
                  ? formatDate(organization.verified_at)
                  : "Not verified"}
              </dd>
              <dt className="text-[#4F5A56]">Authority wallets</dt>
              <dd className="font-mono text-xs text-[#202725]">
                {wallets.length === 0
                  ? "No wallet linked yet"
                  : wallets
                      .map(
                        (w) =>
                          `${w.wallet_address.slice(0, 6)}...${w.wallet_address.slice(-4)} (${w.authority_status})`,
                      )
                      .join(", ")}
              </dd>
            </dl>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Private Verification Evidence</CardTitle>
            <CardDescription>
              Short-lived signed URLs (120 seconds) generated for this authenticated admin session.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <EvidenceDocumentList
              items={evidence}
              emptyLabel="No evidence documents were attached to this organization yet."
            />
          </CardContent>
        </Card>
      </div>

      <AdminDecisionPanel
        organizationId={organization.id}
        verificationStatus={organization.verification_status}
        lifecycleStatus={organization.lifecycle_status}
        openRequest={openRequest}
        hasConflictOfInterest={hasConflictOfInterest}
      />

      <AdminChainPanel
        organizationId={organization.id}
        verificationStatus={organization.verification_status}
        boundWallet={activeWallet?.wallet_address ?? null}
        onChain={onChainSync && onChainSync.program_id === PROGRAM_ID.toBase58() ? onChainSync : null}
        hasConflictOfInterest={hasConflictOfInterest}
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Verification Submission History</CardTitle>
            <CardDescription>
              All requests submitted by organization Owners and their review outcomes.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {history.length === 0 ? (
              <p className="text-sm text-[#4F5A56]">No requests submitted yet.</p>
            ) : (
              <ul className="space-y-3">
                {history.map((entry) => (
                  <li
                    key={entry.verification_id}
                    className="rounded-lg border border-[#EAE4D5] bg-[#F7F3E9]/60 p-3.5 text-sm"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <VerificationRequestBadge status={entry.status} />
                      <span className="text-xs text-[#66726E]">
                        {formatDate(entry.submitted_at)}
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs text-[#4F5A56]">
                      Submitted by {entry.submitted_by_name}
                    </p>
                    {entry.submission_notes ? (
                      <p className="mt-2 text-[#202725]">{entry.submission_notes}</p>
                    ) : null}
                    {entry.reviewed_at ? (
                      <div className="mt-2.5 border-t border-[#DDD5C3] pt-2 text-xs text-[#4F5A56]">
                        <p>
                          <strong>Reviewer:</strong> {entry.reviewed_by_name} ·{" "}
                          {formatDate(entry.reviewed_at)}
                        </p>
                        {entry.review_reason ? (
                          <p className="mt-1">
                            <strong>Reason:</strong> {entry.review_reason}
                          </p>
                        ) : null}
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Organization Admin Audit Trail</CardTitle>
            <CardDescription>
              Immutable append-only administrative decisions recorded for this organization.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {auditLogs.length === 0 ? (
              <p className="text-sm text-[#4F5A56]">
                No administrative audit entries recorded for this organization yet.
              </p>
            ) : (
              <ul className="space-y-3">
                {auditLogs.map((log) => (
                  <li
                    key={log.id}
                    className="rounded-lg border border-[#EAE4D5] bg-[#F7F3E9]/60 p-3.5 text-sm"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <AdminAuditActionBadge action={log.action} />
                      <span className="text-xs text-[#66726E]">
                        {formatDate(log.created_at)}
                      </span>
                    </div>
                    <p className="mt-2 text-xs text-[#4F5A56]">
                      <strong>Actor:</strong> {log.actor_name}
                    </p>
                    <p className="mt-1 text-xs text-[#202725]">
                      <strong>Reason:</strong> {log.reason}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </PageContainer>
  );
}
