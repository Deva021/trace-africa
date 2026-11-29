import * as React from "react";
import { cn } from "@/lib/cn";

export type BadgeVariant =
  | "neutral"
  | "draft"
  | "available"
  | "pending"
  | "syncing"
  | "confirmed"
  | "locked"
  | "danger"
  | "ochre";

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
  dot?: boolean;
}

const BADGE_CLASSES: Record<BadgeVariant, string> = {
  neutral: "border-[#DDD5C3] bg-[#EFE9DA]/70 text-[#4F5A56]",
  draft: "border-[#DFCCA8] bg-[#FBF4E6] text-[#8C6330]",
  available: "border-[#B6D4C9] bg-[#EAF4EF] text-[#143D32]",
  pending: "border-[#E6C995] bg-[#FDF5E4] text-[#9A5B13]",
  syncing: "border-[#E3B875] bg-[#FEF2DC] text-[#9A5B13]",
  confirmed: "border-[#9EC9B8] bg-[#E2F1EA] text-[#143D32]",
  locked: "border-[#CFC9BC] bg-[#EDEBE3] text-[#4F5A56]",
  danger: "border-[#F3B8B8] bg-[#FEF2F2] text-[#B91C1C]",
  ochre: "border-[#DFC69F] bg-[#FBF3E4] text-[#8C6330]",
};

const DOT_CLASSES: Record<BadgeVariant, string> = {
  neutral: "bg-[#66726E]",
  draft: "bg-[#C4965A]",
  available: "bg-[#143D32]",
  pending: "bg-[#C4965A]",
  syncing: "bg-[#C4965A] animate-pulse",
  confirmed: "bg-[#143D32]",
  locked: "bg-[#4F5A56]",
  danger: "bg-[#B91C1C]",
  ochre: "bg-[#C4965A]",
};

/** Status pill and semantic badge with explicit non-conflated color tokens. */
export function Badge({
  className,
  variant = "neutral",
  dot = false,
  children,
  ...props
}: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-sm border px-2 py-0.5 font-mono text-[11px] font-medium leading-4 tracking-[0.01em]",
        BADGE_CLASSES[variant],
        className,
      )}
      {...props}
    >
      {dot ? (
        <span
          aria-hidden="true"
          className={cn("h-1.5 w-1.5 shrink-0 rounded-[1px]", DOT_CLASSES[variant])}
        />
      ) : null}
      {children}
    </span>
  );
}
