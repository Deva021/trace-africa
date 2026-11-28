import { Badge, type BadgeVariant } from "@/components/ui/badge";
import type { VerificationLevel } from "@/lib/types/domain";

const LEVEL_META: Record<
  VerificationLevel,
  { label: string; variant: BadgeVariant; detail: string }
> = {
  self_registered: {
    label: "Self-registered",
    variant: "draft",
    detail: "Organization account exists; identity has not been reviewed.",
  },
  platform_verified: {
    label: "Platform-verified organization",
    variant: "available",
    detail: "TraceAfrica reviewed company identity evidence.",
  },
  cryptographically_verified: {
    label: "Cryptographically verified record",
    variant: "confirmed",
    detail: "Record matches on-chain commitment and required signatures.",
  },
  independently_supported: {
    label: "Independently supported claim",
    variant: "available",
    detail: "Reviewed third-party evidence is linked to this claim.",
  },
};

export interface VerificationBadgeProps {
  level: VerificationLevel;
  showDetail?: boolean;
}

/** Displays non-conflated verification status with explicit scope wording. */
export function VerificationBadge({
  level,
  showDetail = false,
}: VerificationBadgeProps) {
  const meta = LEVEL_META[level];
  return (
    <span className="inline-flex flex-col gap-1">
      <Badge variant={meta.variant} dot title={meta.detail}>
        {meta.label}
      </Badge>
      {showDetail ? (
        <span className="text-xs text-[#4a5d5e]">{meta.detail}</span>
      ) : null}
    </span>
  );
}
