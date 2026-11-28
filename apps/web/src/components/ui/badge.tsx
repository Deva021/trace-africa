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
  neutral: "border-[#dce4e0] bg-[#f2f5f3] text-[#334155]",
  draft: "border-[#e2d4be] bg-[#f7efe3] text-[#8a5d24]",
  available: "border-[#b7dfd1] bg-[#ebf7f2] text-[#0d6e52]",
  pending: "border-[#f3d9a4] bg-[#fef7e6] text-[#9a5b13]",
  syncing: "border-[#f5c27a] bg-[#fff5e5] text-[#b45309]",
  confirmed: "border-[#86c9b3] bg-[#e2f5ee] text-[#0b5a43]",
  locked: "border-[#cbd5e1] bg-[#f1f5f9] text-[#334155]",
  danger: "border-[#fecaca] bg-[#fef2f2] text-[#b91c1c]",
  ochre: "border-[#e0c7a3] bg-[#faf3e8] text-[#926125]",
};

const DOT_CLASSES: Record<BadgeVariant, string> = {
  neutral: "bg-[#64748b]",
  draft: "bg-[#b07d3f]",
  available: "bg-[#0d6e52]",
  pending: "bg-[#d97706]",
  syncing: "bg-[#d97706] animate-pulse",
  confirmed: "bg-[#0d6e52]",
  locked: "bg-[#475569]",
  danger: "bg-[#dc2626]",
  ochre: "bg-[#c4965a]",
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
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium leading-5",
        BADGE_CLASSES[variant],
        className,
      )}
      {...props}
    >
      {dot ? (
        <span
          aria-hidden="true"
          className={cn("h-1.5 w-1.5 rounded-full", DOT_CLASSES[variant])}
        />
      ) : null}
      {children}
    </span>
  );
}
