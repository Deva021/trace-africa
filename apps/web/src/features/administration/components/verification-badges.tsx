import { Badge, type BadgeVariant } from "@/components/ui/badge";
import type { Database } from "@/lib/supabase/database.types";

type RequestStatus = Database["public"]["Enums"]["verification_request_status"];
type AuditAction = Database["public"]["Enums"]["admin_audit_action"];

const REQUEST_STATUS_META: Record<
  RequestStatus,
  { label: string; variant: BadgeVariant }
> = {
  submitted: { label: "Submitted", variant: "pending" },
  under_review: { label: "Under Review", variant: "syncing" },
  approved: { label: "Approved", variant: "confirmed" },
  rejected: { label: "Rejected", variant: "danger" },
  withdrawn: { label: "Withdrawn", variant: "neutral" },
};

export function VerificationRequestBadge({ status }: { status: RequestStatus }) {
  const meta = REQUEST_STATUS_META[status];
  return (
    <Badge variant={meta.variant} dot>
      {meta.label}
    </Badge>
  );
}

const AUDIT_ACTION_META: Record<
  AuditAction,
  { label: string; variant: BadgeVariant }
> = {
  verification_start_review: { label: "Started Review", variant: "syncing" },
  verification_approve: { label: "Approved Verification", variant: "confirmed" },
  verification_reject: { label: "Rejected Verification", variant: "danger" },
  verification_revoke: { label: "Revoked Verification", variant: "danger" },
  organization_suspend: { label: "Suspended Org", variant: "danger" },
  organization_reactivate: { label: "Reactivated Org", variant: "available" },
};

export function AdminAuditActionBadge({ action }: { action: AuditAction }) {
  const meta = AUDIT_ACTION_META[action];
  return <Badge variant={meta.variant}>{meta.label}</Badge>;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export interface EvidenceDisplayItem {
  id: string;
  file_name: string;
  mime_type: string;
  byte_size: number;
  created_at: string;
  signedUrl: string | null;
}

export function EvidenceDocumentList({
  items,
  emptyLabel = "No supporting documents attached.",
}: {
  items: readonly EvidenceDisplayItem[];
  emptyLabel?: string;
}) {
  if (items.length === 0) {
    return <p className="text-sm text-[#4F5A56]">{emptyLabel}</p>;
  }

  return (
    <ul className="divide-y divide-[#EAE4D5] rounded-xl border border-[#DDD5C3] bg-white">
      {items.map((item) => (
        <li
          key={item.id}
          className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm"
        >
          <div className="min-w-0">
            <p className="truncate font-medium text-[#202725]">{item.file_name}</p>
            <p className="text-xs text-[#4F5A56]">
              {item.mime_type} · {formatBytes(item.byte_size)}
            </p>
          </div>
          {item.signedUrl ? (
            <a
              href={item.signedUrl}
              target="_blank"
              rel="noreferrer"
              className="rounded-lg border border-[#DDD5C3] bg-[#F7F3E9] px-3 py-1.5 text-xs font-medium text-[#143D32] hover:bg-[#EAF4EF]"
            >
              View Private File
            </a>
          ) : (
            <span className="text-xs text-[#66726E]">Signed URL unavailable</span>
          )}
        </li>
      ))}
    </ul>
  );
}
