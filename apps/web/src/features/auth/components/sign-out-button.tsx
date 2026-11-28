import { cn } from "@/lib/cn";
import { signOutAction } from "../actions";

export function SignOutButton({ className }: { className?: string }) {
  return (
    <form action={signOutAction}>
      <button
        type="submit"
        className={cn(
          "rounded-lg border border-[#dce4e0] bg-white px-3 py-1.5 text-xs font-semibold text-[#102325] transition-colors hover:bg-[#f2f5f3]",
          className,
        )}
      >
        Sign out
      </button>
    </form>
  );
}
