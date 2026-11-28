import * as React from "react";
import { cn } from "@/lib/cn";

export interface FieldProps {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  required?: boolean;
  children: React.ReactNode;
  className?: string;
}

/** Accessible labeled form field wrapper with hint and validation error messaging. */
export function Field({
  id,
  label,
  hint,
  error,
  required,
  children,
  className,
}: FieldProps) {
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <label
        htmlFor={id}
        className="text-sm font-medium text-[#102325]"
      >
        {label}
        {required ? <span className="ml-1 text-[#dc2626]">*</span> : null}
      </label>
      {children}
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-xs font-medium text-[#dc2626]">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-xs text-[#546869]">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

const CONTROL_BASE =
  "w-full rounded-lg border border-[#dce4e0] bg-white px-3 py-2 text-sm text-[#102325] placeholder:text-[#7c8e8f] transition-colors focus:border-[#0d6e52] focus:outline-2 focus:outline-offset-0 focus:outline-[#0d6e52]/20 disabled:cursor-not-allowed disabled:bg-[#f2f5f3] disabled:text-[#64748b]";

export const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement> & { hasError?: boolean }
>(function Input({ className, hasError, ...props }, ref) {
  return (
    <input
      ref={ref}
      aria-invalid={hasError || undefined}
      className={cn(
        CONTROL_BASE,
        "h-10",
        hasError && "border-[#dc2626] focus:border-[#dc2626] focus:outline-[#dc2626]/20",
        className,
      )}
      {...props}
    />
  );
});

export const Select = React.forwardRef<
  HTMLSelectElement,
  React.SelectHTMLAttributes<HTMLSelectElement> & { hasError?: boolean }
>(function Select({ className, hasError, children, ...props }, ref) {
  return (
    <select
      ref={ref}
      aria-invalid={hasError || undefined}
      className={cn(
        CONTROL_BASE,
        "h-10",
        hasError && "border-[#dc2626] focus:border-[#dc2626] focus:outline-[#dc2626]/20",
        className,
      )}
      {...props}
    >
      {children}
    </select>
  );
});

export const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement> & { hasError?: boolean }
>(function Textarea({ className, hasError, ...props }, ref) {
  return (
    <textarea
      ref={ref}
      aria-invalid={hasError || undefined}
      className={cn(
        CONTROL_BASE,
        "min-h-24 resize-y",
        hasError && "border-[#dc2626] focus:border-[#dc2626] focus:outline-[#dc2626]/20",
        className,
      )}
      {...props}
    />
  );
});
