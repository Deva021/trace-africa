import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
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
    <div className="space-y-8">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#0d6e52]">
            Platform Governance
          </p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-[#102325]">
            Organization Verification &amp; Audit Overview
          </h1>
          <p className="mt-1 text-sm text-[#4a5d5e]">
            Signed in as platform administrator ({admin.email ?? admin.id}). Every decision is logged with reason and
            timestamp.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/admin/organizations" className={buttonVariants()}>
            Open Verification Queue
          </Link>
          <Link
            href="/admin/audit-log"
            className={buttonVariants({ variant: "outline" })}
          >
            Full Audit Log
          </Link>
        </div>
      </header>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader>
            <CardDescription>Awaiting Review</CardDescription>
            <CardTitle className="text-3xl tabular-nums">
              {pendingItems.length}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription>Platform-Verified</CardDescription>
            <CardTitle className="text-3xl text-[#0d6e52] tabular-nums">
              {verifiedCount}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription>Self-Registered (Unverified)</CardDescription>
            <CardTitle className="text-3xl text-[#8a5d24] tabular-nums">
              {unverifiedCount}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription>Rejected / Revoked</CardDescription>
            <CardTitle className="text-3xl text-[#b91c1c] tabular-nums">
              {rejectedOrRevokedCount}
            </CardTitle>
          </CardHeader>
        </Card>
      </section>

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-[#102325]">
            Pending Verification Queue
          </h2>
          <Link
            href="/admin/organizations?status=pending_review"
            className="text-sm font-medium text-[#0d6e52] hover:underline"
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
                    <p className="font-medium text-[#102325]">
                      {item.organization.name}
                    </p>
                    <p className="text-xs text-[#546869]">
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
                  <TableCell className="tabular-nums">
                    {item.evidenceCount} file{item.evidenceCount === 1 ? "" : "s"}
                  </TableCell>
                  <TableCell className="text-xs text-[#546869]">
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
          <h2 className="text-lg font-semibold text-[#102325]">
            Recent Audited Admin Decisions
          </h2>
          <Link
            href="/admin/audit-log"
            className="text-sm font-medium text-[#0d6e52] hover:underline"
          >
            Full audit log →
          </Link>
        </div>

        {recentLogs.length === 0 ? (
          <Card>
            <CardContent className="text-sm text-[#546869]">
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
                      className="font-medium text-[#0d6e52] hover:underline"
                    >
                      {entry.target_organization_name}
                    </Link>
                  </TableCell>
                  <TableCell className="max-w-md truncate text-xs text-[#36494a]">
                    {entry.reason}
                  </TableCell>
                  <TableCell className="text-xs text-[#36494a]">
                    {entry.actor_name}
                  </TableCell>
                  <TableCell className="text-xs text-[#546869]">
                    {formatDate(entry.created_at)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </section>
    </div>
  );
}
