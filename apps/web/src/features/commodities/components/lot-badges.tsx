import { Badge } from "@/components/ui/badge";
import { LIFECYCLE_LABELS } from "../catalog";

/** Marks organization-supplied claims. TraceAfrica has not verified them. */
export function DeclaredBadge({ label = "Declared by organization" }: { label?: string }) {
  return (
    <Badge variant="ochre" title="Information supplied by the organization. TraceAfrica has not independently verified it.">
      {label}
    </Badge>
  );
}

export function LotStatusBadge({ status }: { status: keyof typeof LIFECYCLE_LABELS }) {
  if (status === "draft") {
    return (
      <Badge variant="draft" dot title="Saved off-chain only. Finalization and on-chain registration come in a later step.">
        Draft · not registered on-chain
      </Badge>
    );
  }
  return <Badge variant="neutral">{LIFECYCLE_LABELS[status]}</Badge>;
}
