import * as React from "react";
import { cn } from "@/lib/cn";

export type PageContainerWidth = "wide" | "reading" | "narrow";

export interface PageContainerProps {
  children: React.ReactNode;
  width?: PageContainerWidth;
  className?: string;
}

const WIDTH_CLASSES: Record<PageContainerWidth, string> = {
  wide: "max-w-none",
  reading: "max-w-4xl",
  narrow: "max-w-3xl",
};

/**
 * Shared left-aligned content container for authenticated workspace and governance pages.
 * Keeps page margins, vertical rhythm, and title alignment consistent across routes while
 * allowing appropriate content-width variants for dense tables vs. focused forms.
 */
export function PageContainer({
  children,
  width = "wide",
  className,
}: PageContainerProps) {
  return (
    <div
      className={cn(
        "w-full space-y-6 sm:space-y-8",
        WIDTH_CLASSES[width],
        className,
      )}
    >
      {children}
    </div>
  );
}

export interface PageHeaderProps {
  eyebrow?: string;
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}

/**
 * Editorial page header shared by workspace, onboarding, account, and admin pages.
 * Mirrors the TraceAfrica typography scale and Warm Cream / Deep Teal visual language.
 */
export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
  className,
}: PageHeaderProps) {
  return (
    <div
      className={cn(
        "flex flex-col gap-4 border-b border-[#DDD5C3] pb-6 sm:flex-row sm:items-end sm:justify-between",
        className,
      )}
    >
      <div className="min-w-0 space-y-2">
        {eyebrow ? (
          <p className="font-mono text-[11px] font-medium uppercase tracking-[0.11em] text-[#8C6330]">
            {eyebrow}
          </p>
        ) : null}
        <h1 className="text-2xl font-semibold tracking-[-0.025em] text-[#202725] sm:text-3xl">
          {title}
        </h1>
        {description ? (
          <p className="max-w-2xl text-sm leading-relaxed text-[#4F5A56] sm:text-[15px]">
            {description}
          </p>
        ) : null}
      </div>
      {actions ? (
        <div className="flex shrink-0 flex-wrap items-center gap-2.5">{actions}</div>
      ) : null}
    </div>
  );
}
