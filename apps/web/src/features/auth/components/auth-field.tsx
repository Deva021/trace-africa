import { cn } from "@/lib/cn";

type AuthFieldProps = {
  id: string;
  name: string;
  label: string;
  type: "email" | "password";
  autoComplete: string;
  defaultValue?: string;
  error?: string;
  hint?: string;
  minLength?: number;
  maxLength?: number;
};

/** Labelled auth input with accessible error/hint text styled to TraceAfrica design tokens. */
export function AuthField({
  id,
  name,
  label,
  type,
  autoComplete,
  defaultValue,
  error,
  hint,
  minLength,
  maxLength,
}: AuthFieldProps) {
  const describedBy = [hint ? `${id}-hint` : null, error ? `${id}-error` : null].filter(Boolean).join(" ") || undefined;

  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium tracking-[-0.01em] text-[#202725]">
        {label}
      </label>
      <input
        id={id}
        name={name}
        type={type}
        autoComplete={autoComplete}
        defaultValue={defaultValue}
        required
        minLength={minLength}
        maxLength={maxLength}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className={cn(
          "block h-11 w-full rounded-md border border-[#D4CCB8] bg-white px-3.5 text-sm text-[#202725] placeholder:text-[#7D8783] transition-all duration-150 focus:border-[#143D32] focus:outline-none focus:ring-2 focus:ring-[#143D32]/15",
          error && "border-[#B91C1C] focus:border-[#B91C1C] focus:ring-[#B91C1C]/15",
        )}
      />
      {hint ? (
        <p id={`${id}-hint`} className="text-xs leading-relaxed text-[#66726E]">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-xs font-medium text-[#B91C1C]">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function FormAlert({ tone, children }: { tone: "error" | "success" | "info"; children: React.ReactNode }) {
  const styles = {
    error: "border-[#F3B8B8] bg-[#FEF2F2] text-[#991B1B]",
    success: "border-[#B6D4C9] bg-[#EAF4EF] text-[#143D32]",
    info: "border-[#DFCCA8] bg-[#FBF4E6] text-[#8C6330]",
  }[tone];

  const dot = {
    error: "bg-[#B91C1C]",
    success: "bg-[#143D32]",
    info: "bg-[#C4965A]",
  }[tone];

  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={`flex items-start gap-2.5 rounded-lg border px-4 py-3 text-sm leading-relaxed ${styles}`}
    >
      <span aria-hidden="true" className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-[1px] ${dot}`} />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
