"use client";

import * as React from "react";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/button";

export function Skeleton({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      aria-hidden="true"
      className={cn("animate-pulse rounded-lg bg-[#e4ebe7]", className)}
      {...props}
    />
  );
}

export interface LoadingStateProps {
  title?: string;
  description?: string;
  rows?: number;
  className?: string;
}

/** Standardized loading display with accessible live status and layout skeletons. */
export function LoadingState({
  title = "Loading workspace data",
  description = "Fetching verifiable state from the server.",
  rows = 3,
  className,
}: LoadingStateProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        "rounded-xl border border-[#dce4e0] bg-white p-6",
        className,
      )}
    >
      <div className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className="h-4 w-4 animate-spin rounded-full border-2 border-[#0d6e52] border-t-transparent"
        />
        <div>
          <p className="text-sm font-semibold text-[#102325]">{title}</p>
          <p className="text-xs text-[#4a5d5e]">{description}</p>
        </div>
      </div>
      <div className="mt-5 space-y-3">
        {Array.from({ length: rows }).map((_, index) => (
          <Skeleton
            key={index}
            className={cn("h-4", index === rows - 1 ? "w-2/3" : "w-full")}
          />
        ))}
      </div>
    </div>
  );
}

export interface ErrorStateProps {
  title?: string;
  message: string;
  code?: string;
  onRetry?: () => void;
  retryLabel?: string;
  action?: React.ReactNode;
  className?: string;
}

/** Explicit error state surfacing safe messages and optional retry recovery. */
export function ErrorState({
  title = "Unable to load this view",
  message,
  code,
  onRetry,
  retryLabel = "Try again",
  action,
  className,
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className={cn(
        "rounded-xl border border-[#fecaca] bg-[#fef2f2] p-6 text-[#7f1d1d]",
        className,
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#dc2626] text-xs font-bold text-white">
              !
            </span>
            <h3 className="text-sm font-semibold text-[#7f1d1d]">{title}</h3>
            {code ? (
              <span className="rounded border border-[#fca5a5] bg-white px-2 py-0.5 font-mono text-[11px] text-[#991b1b]">
                {code}
              </span>
            ) : null}
          </div>
          <p className="text-sm leading-6 text-[#991b1b]">{message}</p>
        </div>
        {(onRetry || action) ? (
          <div className="flex items-center gap-2">
            {onRetry ? (
              <Button variant="outline" size="sm" onClick={onRetry}>
                {retryLabel}
              </Button>
            ) : null}
            {action}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export interface EmptyStateProps {
  title: string;
  description: string;
  badge?: string;
  action?: React.ReactNode;
  className?: string;
}

/** Standardized empty / unpopulated state with honest boundary messaging. */
export function EmptyState({
  title,
  description,
  badge,
  action,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-start justify-between gap-4 rounded-xl border border-dashed border-[#c7d4cd] bg-white p-6 sm:flex-row sm:items-center",
        className,
      )}
    >
      <div className="space-y-1.5">
        {badge ? (
          <span className="inline-block rounded-full border border-[#e2d4be] bg-[#f7efe3] px-2.5 py-0.5 text-xs font-medium text-[#8a5d24]">
            {badge}
          </span>
        ) : null}
        <h3 className="text-sm font-semibold text-[#102325]">{title}</h3>
        <p className="max-w-xl text-sm text-[#4a5d5e]">{description}</p>
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}
