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
        className="text-sm font-medium tracking-[-0.01em] text-[#202725]"
      >
        {label}
        {required ? <span className="ml-1 text-[#B91C1C]">*</span> : null}
      </label>
      {children}
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-xs font-medium text-[#B91C1C]">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-xs leading-relaxed text-[#66726E]">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

const CONTROL_BASE =
  "w-full rounded-md border border-[#D4CCB8] bg-white px-3 py-2 text-sm text-[#202725] placeholder:text-[#7D8783] transition-all duration-150 focus:border-[#143D32] focus:outline-none focus:ring-2 focus:ring-[#143D32]/15 disabled:cursor-not-allowed disabled:bg-[#EFE9DA]/60 disabled:text-[#66726E]";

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
        hasError && "border-[#B91C1C] focus:border-[#B91C1C] focus:ring-[#B91C1C]/15",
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
        hasError && "border-[#B91C1C] focus:border-[#B91C1C] focus:ring-[#B91C1C]/15",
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
        hasError && "border-[#B91C1C] focus:border-[#B91C1C] focus:ring-[#B91C1C]/15",
        className,
      )}
      {...props}
    />
  );
});
