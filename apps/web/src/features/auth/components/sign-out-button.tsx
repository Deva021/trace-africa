import { signOutAction } from "../actions";

export function SignOutButton() {
  return (
    <form action={signOutAction}>
      <button
        type="submit"
        className="rounded-lg border border-emerald-800/30 px-4 py-2 text-sm font-semibold text-emerald-900 hover:bg-emerald-50"
      >
        Sign out
      </button>
    </form>
  );
}
