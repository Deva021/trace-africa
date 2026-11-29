import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageContainer } from "@/components/layouts/page-container";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Eyebrow } from "@/components/ui/eyebrow";
import { EmptyState } from "@/components/ui/states";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { AdminAuditActionBadge } from "@/features/administration/components/verification-badges";
import {
  listAdminAuditLogs,
  listAdminOrganizations,
  requirePlatformAdmin,
} from "@/features/administration/server/platform-admin";
import { VerificationStatusBadge } from "@/features/organizations/components/badges";
import { formatDate } from "@/features/organizations/format";
import { toOrganizationVerificationStatus } from "@/features/organizations/verification-status";

export const metadata: Metadata = { title: "Platform Administration" };

export default async function AdminPage() {
  const admin = await requirePlatformAdmin("/admin");
  if (!admin) {
    notFound();
  }

  const [queueItems, recentLogs] = await Promise.all([
    listAdminOrganizations(),
    listAdminAuditLogs(10),
  ]);

  const pendingItems = queueItems.filter(
    (item) => item.organization.verification_status === "pending",
  );
  const verifiedCount = queueItems.filter(
    (item) => item.organization.verification_status === "verified",
  ).length;
  const unverifiedCount = queueItems.filter(
    (item) => item.organization.verification_status === "unverified",
  ).length;
  const rejectedOrRevokedCount = queueItems.filter((item) =>
    ["rejected", "revoked"].includes(item.organization.verification_status),
  ).length;

  return (
    <PageContainer width="wide">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[#DDD5C3] pb-6">
        <div className="space-y-2">
          <Eyebrow tone="copper">Platform Governance</Eyebrow>
          <h1 className="text-3xl font-medium tracking-[-0.03em] text-[#202725]">
            Organization Verification &amp; Audit Overview
          </h1>
          <p className="text-sm text-[#4F5A56]">
            Signed in as platform administrator (<span className="font-mono text-xs">{admin.email ?? admin.id}</span>).
            Every decision is logged with reason and timestamp.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/admin/organizations" className={buttonVariants({ size: "sm" })}>
            Open Verification Queue
          </Link>
          <Link
            href="/admin/audit-log"
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            Full Audit Log
          </Link>
        </div>
      </header>

      {/* Flush 4-column KPI strip */}
      <section aria-label="Organization verification counts">
        <div className="grid divide-y divide-[#DDD5C3] overflow-hidden rounded-xl border border-[#DDD5C3] bg-[#FCFBF7] sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
          <div className="p-5 sm:border-r sm:border-b sm:border-[#DDD5C3] lg:border-r-0 lg:border-b-0">
            <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#4F5A56]">
              Awaiting Review
            </p>
            <p className="mt-2 font-mono text-3xl font-medium text-[#202725] tabular-nums">
              {pendingItems.length}
            </p>
          </div>
          <div className="p-5 sm:border-b sm:border-[#DDD5C3] lg:border-b-0">
            <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#4F5A56]">
              Platform-Verified
            </p>
            <p className="mt-2 font-mono text-3xl font-medium text-[#143D32] tabular-nums">
              {verifiedCount}
            </p>
          </div>
          <div className="p-5 sm:border-r sm:border-[#DDD5C3] lg:border-r-0">
            <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#4F5A56]">
              Self-Registered
            </p>
            <p className="mt-2 font-mono text-3xl font-medium text-[#8C6330] tabular-nums">
              {unverifiedCount}
            </p>
          </div>
          <div className="p-5">
            <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#4F5A56]">
              Rejected / Revoked
            </p>
            <p className="mt-2 font-mono text-3xl font-medium text-[#B91C1C] tabular-nums">
              {rejectedOrRevokedCount}
            </p>
          </div>
        </div>
      </section>

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold tracking-[-0.02em] text-[#202725]">
            Pending Verification Queue
          </h2>
          <Link
            href="/admin/organizations?status=pending_review"
            className="text-sm font-medium text-[#143D32] underline-offset-4 hover:underline"
          >
            View all →
          </Link>
        </div>

        {pendingItems.length === 0 ? (
          <EmptyState
            badge="Queue Clear"
            title="No pending organization verification requests"
            description="New submissions from organization Owners will appear here for identity and evidence review."
            action={
              <Link
                href="/admin/organizations"
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                Browse All Organizations
              </Link>
            }
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Organization</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Evidence</TableHead>
                <TableHead>Submitted</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {pendingItems.slice(0, 6).map((item) => (
                <TableRow key={item.organization.id}>
                  <TableCell>
                    <p className="font-medium text-[#202725]">
                      {item.organization.name}
                    </p>
                    <p className="text-xs text-[#66726E]">
                      {item.organization.legal_name ?? "No legal name provided"}
                    </p>
                  </TableCell>
                  <TableCell>
                    <VerificationStatusBadge
                      status={toOrganizationVerificationStatus(
                        item.organization.verification_status,
                      )}
                    />
                  </TableCell>
                  <TableCell className="font-mono text-xs tabular-nums">
                    {item.evidenceCount} file{item.evidenceCount === 1 ? "" : "s"}
                  </TableCell>
                  <TableCell className="text-xs text-[#4F5A56]">
                    {item.latestVerification
                      ? formatDate(item.latestVerification.submitted_at)
                      : "—"}
                  </TableCell>
                  <TableCell className="text-right">
                    <Link
                      href={`/admin/organizations/${item.organization.id}`}
                      className={buttonVariants({ size: "sm" })}
                    >
                      Inspect &amp; Review
                    </Link>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </section>

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold tracking-[-0.02em] text-[#202725]">
            Recent Audited Admin Decisions
          </h2>
          <Link
            href="/admin/audit-log"
            className="text-sm font-medium text-[#143D32] underline-offset-4 hover:underline"
          >
            Full audit log →
          </Link>
        </div>

        {recentLogs.length === 0 ? (
          <Card>
            <CardContent className="text-sm text-[#4F5A56]">
              No administrative verification decisions have been recorded yet.
            </CardContent>
          </Card>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Action</TableHead>
                <TableHead>Organization</TableHead>
                <TableHead>Reason</TableHead>
                <TableHead>Reviewer</TableHead>
                <TableHead>When</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {recentLogs.map((entry) => (
                <TableRow key={entry.id}>
                  <TableCell>
                    <AdminAuditActionBadge action={entry.action} />
                  </TableCell>
                  <TableCell>
                    <Link
                      href={`/admin/organizations/${entry.target_organization_id}`}
                      className="font-medium text-[#143D32] underline-offset-4 hover:underline"
                    >
                      {entry.target_organization_name}
                    </Link>
                  </TableCell>
                  <TableCell className="max-w-md truncate text-xs text-[#4F5A56]">
                    {entry.reason}
                  </TableCell>
                  <TableCell className="text-xs text-[#4F5A56]">
                    {entry.actor_name}
                  </TableCell>
                  <TableCell className="text-xs text-[#66726E]">
                    {formatDate(entry.created_at)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </section>
    </PageContainer>
  );
}
