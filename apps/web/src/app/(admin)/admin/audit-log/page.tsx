import type { Metadata } from "next";
import Link from "next/link";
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
    <div className="space-y-6">
      <header>
        <Link
          href="/admin"
          className="text-sm font-medium text-[#0d6e52] hover:underline"
        >
          ← Admin Overview
        </Link>
        <h1 className="mt-1 text-3xl font-bold tracking-tight text-[#102325]">
          Platform Admin Audit Log
        </h1>
        <p className="mt-1 text-sm text-[#4a5d5e]">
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
                <TableCell className="whitespace-nowrap text-xs text-[#546869]">
                  {formatDate(entry.created_at)}
                </TableCell>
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
                <TableCell className="text-xs text-[#36494a]">
                  {entry.previous_verification_status !== entry.new_verification_status
                    ? `${entry.previous_verification_status ?? "—"} → ${entry.new_verification_status ?? "—"}`
                    : `${entry.previous_lifecycle_status ?? "—"} → ${entry.new_lifecycle_status ?? "—"}`}
                </TableCell>
                <TableCell className="text-xs text-[#36494a]">
                  {entry.actor_name}
                </TableCell>
                <TableCell className="max-w-md text-xs text-[#102325]">
                  {entry.reason}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
