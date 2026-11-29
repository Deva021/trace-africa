"use client";

import * as React from "react";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/button";
import { Eyebrow } from "@/components/ui/eyebrow";

export function Skeleton({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      aria-hidden="true"
      className={cn("animate-pulse rounded-md bg-[#EAE4D5]", className)}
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
        "rounded-xl border border-[#DDD5C3] bg-[#FCFBF7] p-6",
        className,
      )}
    >
      <div className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className="h-4 w-4 animate-spin rounded-full border-2 border-[#143D32] border-t-transparent"
        />
        <div>
          <p className="text-sm font-semibold tracking-[-0.01em] text-[#202725]">{title}</p>
          <p className="text-xs text-[#4F5A56]">{description}</p>
        </div>
      </div>
      <div className="mt-5 space-y-3">
        {Array.from({ length: rows }).map((_, index) => (
          <Skeleton
            key={index}
            className={cn("h-3.5", index === rows - 1 ? "w-2/3" : "w-full")}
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
        "rounded-xl border border-[#F3B8B8] bg-[#FEF2F2] p-6 text-[#7F1D1D]",
        className,
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex h-5 w-5 items-center justify-center rounded-sm bg-[#B91C1C] font-mono text-xs font-bold text-white">
              !
            </span>
            <h3 className="text-sm font-semibold text-[#7F1D1D]">{title}</h3>
            {code ? (
              <span className="rounded-sm border border-[#F3B8B8] bg-white px-2 py-0.5 font-mono text-[11px] text-[#991B1B]">
                {code}
              </span>
            ) : null}
          </div>
          <p className="text-sm leading-6 text-[#991B1B]">{message}</p>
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

/** Honest empty state indicating absence of records without fake metrics. */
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
        "rounded-xl border border-dashed border-[#CFC6B2] bg-[#FCFBF7] px-6 py-10 text-center",
        className,
      )}
    >
      {badge ? (
        <div className="mb-3 flex justify-center">
          <Eyebrow tone="copper">{badge}</Eyebrow>
        </div>
      ) : null}
      <h3 className="text-base font-semibold tracking-[-0.02em] text-[#202725]">{title}</h3>
      <p className="mx-auto mt-1.5 max-w-md text-sm leading-relaxed text-[#4F5A56]">{description}</p>
      {action ? <div className="mt-5 flex justify-center">{action}</div> : null}
    </div>
  );
}
