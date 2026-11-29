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
  complete: "border-[#143D32] bg-[#143D32] text-[#F7F3E9]",
  current: "border-[#143D32] bg-[#EAF4EF] text-[#143D32]",
  syncing: "border-[#C4965A] bg-[#FBF3E4] text-[#8C6330]",
  error: "border-[#B91C1C] bg-[#FEF2F2] text-[#B91C1C]",
  upcoming: "border-[#DDD5C3] bg-white text-[#66726E]",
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
          className="flex items-start gap-3 rounded-lg border border-[#EAE4D5] bg-white p-3 transition-colors"
        >
          <span
            className={cn(
              "mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-sm border font-mono text-xs font-semibold tabular-nums",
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
            <p className="text-sm font-medium text-[#202725]">{step.label}</p>
            {step.description ? (
              <p className="mt-0.5 text-xs text-[#4F5A56]">{step.description}</p>
            ) : null}
          </div>
        </li>
      ))}
    </ol>
  );
}
