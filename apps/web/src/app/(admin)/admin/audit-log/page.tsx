import type { Metadata } from "next";
import Link from "next/link";
import { PageContainer } from "@/components/layouts/page-container";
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
  requirePlatformAdmin,
} from "@/features/administration/server/platform-admin";
import { formatDate } from "@/features/organizations/format";

export const metadata: Metadata = { title: "Admin Audit Log" };

export default async function AdminAuditLogPage() {
  await requirePlatformAdmin("/admin/audit-log");
  const logs = await listAdminAuditLogs(150);

  return (
    <PageContainer width="wide">
      <header className="space-y-2 border-b border-[#DDD5C3] pb-6">
        <Link
          href="/admin"
          className="text-sm font-medium text-[#143D32] underline-offset-4 hover:underline"
        >
          ← Admin Overview
        </Link>
        <div className="pt-1">
          <Eyebrow tone="copper">Immutable Log</Eyebrow>
        </div>
        <h1 className="pt-1 text-3xl font-medium tracking-[-0.03em] text-[#202725]">
          Platform Admin Audit Log
        </h1>
        <p className="text-sm text-[#4F5A56]">
          Append-only record of organization verifications, rejections, revocations, and lifecycle actions.
        </p>
      </header>

      {logs.length === 0 ? (
        <EmptyState
          badge="No decisions recorded"
          title="Admin audit log is empty"
          description="Every verification approval, rejection, revocation, and suspension will appear here permanently."
        />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Timestamp</TableHead>
              <TableHead>Action</TableHead>
              <TableHead>Organization</TableHead>
              <TableHead>Transition</TableHead>
              <TableHead>Reviewer</TableHead>
              <TableHead>Reason</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {logs.map((entry) => (
              <TableRow key={entry.id}>
                <TableCell className="whitespace-nowrap font-mono text-xs text-[#66726E]">
                  {formatDate(entry.created_at)}
                </TableCell>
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
                <TableCell className="font-mono text-xs text-[#4F5A56]">
                  {entry.previous_verification_status !== entry.new_verification_status
                    ? `${entry.previous_verification_status ?? "—"} → ${entry.new_verification_status ?? "—"}`
                    : `${entry.previous_lifecycle_status ?? "—"} → ${entry.new_lifecycle_status ?? "—"}`}
                </TableCell>
                <TableCell className="text-xs text-[#4F5A56]">
                  {entry.actor_name}
                </TableCell>
                <TableCell className="max-w-md text-xs text-[#202725]">
                  {entry.reason}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </PageContainer>
  );
}
