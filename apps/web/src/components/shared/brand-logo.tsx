import Image from "next/image";
import { cn } from "@/lib/cn";

export interface BrandLogoProps {
  /** Surface context: "light" for Warm Cream / White surfaces, "dark" for Deep Teal. */
  surface?: "light" | "dark";
  size?: "sm" | "md" | "lg";
  showTagline?: boolean;
  className?: string;
}

const SIZE_MAP = {
  sm: { box: 28, text: "text-base" },
  md: { box: 34, text: "text-lg" },
  lg: { box: 42, text: "text-xl" },
} as const;

/**
 * Official TraceAfrica brand lockup using the provided emblem asset from /reference.
 * Preserves the mark's exact 1:1 proportions and presents it in a high-contrast
 * badge container so it reads crisply on both Warm Cream and Deep Teal surfaces.
 */
export function BrandLogo({
  surface = "light",
  size = "md",
  showTagline = false,
  className,
}: BrandLogoProps) {
  const dims = SIZE_MAP[size];

  return (
    <span className={cn("inline-flex items-center gap-2.5 select-none", className)}>
      <span
        className={cn(
          "relative shrink-0 overflow-hidden rounded-lg bg-[#143033] ring-1",
          surface === "dark" ? "ring-[#C4965A]/40" : "ring-[#143D32]/20",
        )}
        style={{ width: dims.box, height: dims.box }}
      >
        <Image
          src="/brand/traceafrica-mark.jpg"
          alt=""
          width={dims.box}
          height={dims.box}
          className="h-full w-full object-cover"
          unoptimized
          priority
        />
      </span>
      <span className="flex flex-col leading-none">
        <span
          className={cn(
            "font-semibold tracking-[-0.03em]",
            dims.text,
            surface === "dark" ? "text-[#F7F3E9]" : "text-[#202725]",
          )}
        >
          TraceAfrica<span className="text-[#C4965A]">.</span>
        </span>
        {showTagline ? (
          <span
            className={cn(
              "mt-0.5 font-mono text-[10px] uppercase tracking-[0.1em]",
              surface === "dark" ? "text-[#C4965A]" : "text-[#4F5A56]",
            )}
          >
            Verifiable Origin
          </span>
        ) : null}
      </span>
    </span>
  );
}
