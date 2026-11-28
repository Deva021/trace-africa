import * as React from "react";
import { cn } from "@/lib/cn";

export type StepStatus = "complete" | "current" | "upcoming" | "syncing" | "error";

export interface StepItem {
  id: string;
  label: string;
  description?: string;
  status: StepStatus;
}

export interface StepperProps {
  steps: readonly StepItem[];
  orientation?: "horizontal" | "vertical";
  className?: string;
}

const INDICATOR_CLASSES: Record<StepStatus, string> = {
  complete: "border-[#0d6e52] bg-[#0d6e52] text-white",
  current: "border-[#0d6e52] bg-[#ebf7f2] text-[#0d6e52]",
  syncing: "border-[#d97706] bg-[#fff5e5] text-[#b45309]",
  error: "border-[#dc2626] bg-[#fef2f2] text-[#b91c1c]",
  upcoming: "border-[#dce4e0] bg-white text-[#64748b]",
};

/** Multi-step workflow progress indicator for batch, sale, and chain states. */
export function Stepper({
  steps,
  orientation = "horizontal",
  className,
}: StepperProps) {
  return (
    <ol
      aria-label="Workflow progress"
      className={cn(
        orientation === "horizontal"
          ? "grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
          : "flex flex-col gap-3",
        className,
      )}
    >
      {steps.map((step, index) => (
        <li
          key={step.id}
          aria-current={step.status === "current" ? "step" : undefined}
          className="flex items-start gap-3 rounded-xl border border-[#e5ece8] bg-white p-3"
        >
          <span
            className={cn(
              "mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-semibold tabular-nums",
              INDICATOR_CLASSES[step.status],
            )}
          >
            {step.status === "complete"
              ? "✓"
              : step.status === "error"
                ? "!"
                : index + 1}
          </span>
          <div className="min-w-0">
            <p className="text-sm font-medium text-[#102325]">{step.label}</p>
            {step.description ? (
              <p className="mt-0.5 text-xs text-[#4a5d5e]">{step.description}</p>
            ) : null}
          </div>
        </li>
      ))}
    </ol>
  );
}
