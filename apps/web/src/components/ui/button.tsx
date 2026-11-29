import * as React from "react";
import { cn } from "@/lib/cn";

export type ButtonVariant =
  | "primary"
  | "secondary"
  | "outline"
  | "ghost"
  | "danger";

export type ButtonSize = "sm" | "md" | "lg";

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "bg-[#143D32] text-[#F7F3E9] border border-[#143D32] hover:bg-[#0E2C24] hover:border-[#0E2C24] shadow-[0_1px_2px_rgba(20,48,51,0.12)]",
  secondary:
    "bg-[#143033] text-[#F7F3E9] border border-[#143033] hover:bg-[#0E2325] hover:border-[#0E2325] shadow-[0_1px_2px_rgba(20,48,51,0.12)]",
  outline:
    "bg-[#FCFBF7] text-[#202725] border border-[#DDD5C3] hover:bg-[#EFE9DA] hover:border-[#C8BEA8]",
  ghost:
    "bg-transparent text-[#202725] border border-transparent hover:bg-[#EFE9DA]/80",
  danger:
    "bg-[#B91C1C] text-white border border-[#B91C1C] hover:bg-[#991B1B] shadow-[0_1px_2px_rgba(185,28,28,0.12)]",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: "h-8 px-3 text-xs font-medium rounded-md gap-1.5",
  md: "h-10 px-4 text-sm font-medium rounded-md gap-2",
  lg: "h-11 px-5 text-sm font-medium rounded-md gap-2",
};

const BASE_CLASSES =
  "inline-flex items-center justify-center whitespace-nowrap transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.985] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#143D32] disabled:pointer-events-none disabled:opacity-50";

/** Button styling for elements that must not be <button>, such as navigation links. */
export function buttonVariants({
  variant = "primary",
  size = "md",
  className,
}: { variant?: ButtonVariant; size?: ButtonSize; className?: string } = {}): string {
  return cn(BASE_CLASSES, VARIANT_CLASSES[variant], SIZE_CLASSES[size], className);
}

/** Shared accessible button primitive without domain-specific authority logic. */
export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  function Button(
    {
      className,
      variant = "primary",
      size = "md",
      loading = false,
      disabled,
      type = "button",
      children,
      ...props
    },
    ref,
  ) {
    return (
      <button
        ref={ref}
        type={type}
        disabled={disabled || loading}
        aria-busy={loading || undefined}
        className={buttonVariants({ variant, size, className })}
        {...props}
      >
        {loading ? (
          <span
            aria-hidden="true"
            className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent"
          />
        ) : null}
        {children}
      </button>
    );
  },
);
