import * as React from "react";
import { cn } from "@/lib/cn";

export interface EyebrowProps extends React.HTMLAttributes<HTMLSpanElement> {
  tone?: "copper" | "forest" | "cream";
  surface?: "light" | "dark";
}

/**
 * Editorial section eyebrow inspired by the Payflow visual system:
 * crisp 1px border, uppercase monospace label, and a 6px square accent marker.
 */
export function Eyebrow({
  children,
  tone = "copper",
  surface = "light",
  className,
  ...props
}: EyebrowProps) {
  const dotClass =
    tone === "copper"
      ? "bg-[#C4965A]"
      : tone === "cream"
        ? "bg-[#F7F3E9]"
        : "bg-[#143D32]";

  return (
    <span
      className={cn(
        "inline-flex items-center gap-2 rounded-sm border px-2.5 py-1 font-mono text-[11px] font-medium uppercase tracking-[0.11em]",
        surface === "dark"
          ? "border-[#2A5357] bg-[#143033]/90 text-[#F7F3E9]/90"
          : "border-[#DDD5C3] bg-[#FCFBF7] text-[#4F5A56]",
        className,
      )}
      {...props}
    >
      <span aria-hidden="true" className={cn("h-1.5 w-1.5 shrink-0 rounded-[1px]", dotClass)} />
      <span>{children}</span>
    </span>
  );
}
