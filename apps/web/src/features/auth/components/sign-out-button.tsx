import { cn } from "@/lib/cn";
import { signOutAction } from "../actions";

export function SignOutButton({ className }: { className?: string }) {
  return (
    <form action={signOutAction}>
      <button
        type="submit"
        className={cn(
          "inline-flex h-9 items-center justify-center rounded-md border border-[#DDD5C3] bg-[#FCFBF7] px-3 text-xs font-medium text-[#202725] transition-colors duration-150 hover:bg-[#EFE9DA] hover:border-[#C8BEA8]",
          className,
        )}
      >
        Sign out
      </button>
    </form>
  );
}
