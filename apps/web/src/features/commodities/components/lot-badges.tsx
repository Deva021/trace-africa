import { Badge, type BadgeVariant } from "@/components/ui/badge";
import { LIFECYCLE_LABELS } from "../catalog";

const STATUS_BADGE_META: Record<
  keyof typeof LIFECYCLE_LABELS,
  { label: string; variant: BadgeVariant; title: string }
> = {
  draft: {
    label: "Draft · not registered on-chain",
    variant: "draft",
    title: "Saved off-chain only. Editable until signed and registered on Solana Devnet.",
  },
  available: {
    label: "Available · registered on-chain",
    variant: "available",
    title: "Finalized and committed on Solana Devnet. Content and sources are locked.",
  },
  transfer_pending: {
    label: "Transfer pending",
    variant: "pending",
    title: "A custody handoff is awaiting recipient wallet acceptance.",
  },
  consumed: {
    label: "Consumed",
    variant: "locked",
    title: "Consumed as an input in a two-input transformation.",
  },
};

/** Marks organization-supplied claims. TraceAfrica has not verified them. */
export function DeclaredBadge({ label = "Declared by organization" }: { label?: string }) {
  return (
    <Badge variant="ochre" title="Information supplied by the organization. TraceAfrica has not independently verified it.">
      {label}
    </Badge>
  );
}

export function LotStatusBadge({ status }: { status: keyof typeof LIFECYCLE_LABELS }) {
  const meta = STATUS_BADGE_META[status];
  return (
    <Badge variant={meta.variant} dot title={meta.title}>
      {meta.label}
    </Badge>
  );
}
