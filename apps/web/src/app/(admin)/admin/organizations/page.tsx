import type { Metadata } from "next";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/states";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { VerificationRequestBadge } from "@/features/administration/components/verification-badges";
import {
  listAdminOrganizations,
  requirePlatformAdmin,
} from "@/features/administration/server/platform-admin";
import { VerificationStatusBadge } from "@/features/organizations/components/badges";
import { countryName } from "@/features/organizations/countries";
import { formatDate } from "@/features/organizations/format";
import {
  ORGANIZATION_LIFECYCLE_LABELS,
  toOrganizationVerificationStatus,
} from "@/features/organizations/verification-status";
import type { OrganizationVerificationStatus } from "@/lib/types/domain";

export const metadata: Metadata = { title: "Organization Verification Queue" };

const FILTERS: ReadonlyArray<{
  key: "all" | OrganizationVerificationStatus;
  label: string;
}> = [
  { key: "all", label: "All" },
  { key: "pending_review", label: "Pending Review" },
  { key: "self_registered", label: "Self-Registered" },
  { key: "verified", label: "Platform-Verified" },
  { key: "rejected", label: "Rejected" },
  { key: "revoked", label: "Revoked" },
];

export default async function AdminOrganizationsQueuePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requirePlatformAdmin("/admin/organizations");
  const params = await searchParams;
  const rawFilter = typeof params.status === "string" ? params.status : "all";
  const activeFilter = FILTERS.some((f) => f.key === rawFilter)
    ? (rawFilter as "all" | OrganizationVerificationStatus)
    : "all";

  const items = await listAdminOrganizations();
  const filtered =
    activeFilter === "all"
      ? items
      : items.filter(
          (item) =>
            toOrganizationVerificationStatus(
              item.organization.verification_status,
            ) === activeFilter,
        );

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link
            href="/admin"
            className="text-sm font-medium text-[#0d6e52] hover:underline"
          >
            ← Admin Overview
          </Link>
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-[#102325]">
            Organization Verification Queue
          </h1>
          <p className="mt-1 text-sm text-[#4a5d5e]">
            Inspect legal identity records and private storage evidence before approving commercial eligibility.
          </p>
        </div>
      </header>

      <nav aria-label="Filter organizations by verification status" className="flex flex-wrap gap-2">
        {FILTERS.map((filter) => (
          <Link
            key={filter.key}
            href={
              filter.key === "all"
                ? "/admin/organizations"
                : `/admin/organizations?status=${filter.key}`
            }
            className={buttonVariants({
              size: "sm",
              variant: activeFilter === filter.key ? "secondary" : "outline",
            })}
          >
            {filter.label}
          </Link>
        ))}
      </nav>

      {filtered.length === 0 ? (
        <EmptyState
          badge="No matches"
          title="No organizations match this verification filter"
          description="Try switching to All or another status tab."
        />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Organization</TableHead>
              <TableHead>Country</TableHead>
              <TableHead>Org Verification</TableHead>
              <TableHead>On-Chain</TableHead>
              <TableHead>Latest Request</TableHead>
              <TableHead>Evidence</TableHead>
              <TableHead>Lifecycle</TableHead>
              <TableHead className="text-right">Review</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.map((item) => {
              const verificationStatus = toOrganizationVerificationStatus(
                item.organization.verification_status,
              );
              return (
                <TableRow key={item.organization.id}>
                  <TableCell>
                    <p className="font-medium text-[#102325]">
                      {item.organization.name}
                    </p>
                    <p className="text-xs text-[#546869]">
                      Reg: {item.organization.registration_number ?? "Not provided"}
                    </p>
                  </TableCell>
                  <TableCell className="text-xs text-[#36494a]">
                    {countryName(item.organization.country_code) ?? "—"}
                  </TableCell>
                  <TableCell>
                    <VerificationStatusBadge status={verificationStatus} />
                  </TableCell>
                  <TableCell>
                    {item.onChainSynced ? (
                      <Badge variant="available" dot>Synced</Badge>
                    ) : item.boundWalletAddress ? (
                      <Badge variant="pending" dot>Wallet bound</Badge>
                    ) : (
                      <Badge variant="neutral">No wallet</Badge>
                    )}
                  </TableCell>
                  <TableCell>
                    {item.latestVerification ? (
                      <div className="space-y-1">
                        <VerificationRequestBadge
                          status={item.latestVerification.status}
                        />
                        <p className="text-[11px] text-[#546869]">
                          {formatDate(item.latestVerification.submitted_at)}
                        </p>
                      </div>
                    ) : (
                      <span className="text-xs text-[#7c8e8f]">No submission</span>
                    )}
                  </TableCell>
                  <TableCell className="text-xs tabular-nums">
                    {item.evidenceCount} file{item.evidenceCount === 1 ? "" : "s"}
                  </TableCell>
                  <TableCell className="text-xs text-[#36494a]">
                    {ORGANIZATION_LIFECYCLE_LABELS[item.organization.lifecycle_status]}
                  </TableCell>
                  <TableCell className="text-right">
                    <Link
                      href={`/admin/organizations/${item.organization.id}`}
                      className={buttonVariants({ size: "sm", variant: "outline" })}
                    >
                      Open Case
                    </Link>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
