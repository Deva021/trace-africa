import type { Metadata } from "next";
import { SiteHeader } from "@/components/layouts/site-header";
import { FormAlert } from "@/features/auth/components/auth-field";
import { SignOutButton } from "@/features/auth/components/sign-out-button";
import { requireUser } from "@/features/auth/server/session";
import { listMyActiveMemberships } from "@/features/organizations/server/memberships";

export const metadata: Metadata = { title: "Your account | TraceAfrica" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const VERIFICATION_LABELS: Record<string, string> = {
  unverified: "Self-registered (not verified)",
  pending: "Verification pending",
  verified: "Platform-verified",
  rejected: "Verification rejected",
  revoked: "Verification revoked",
};

export default async function AccountPage({ searchParams }: { searchParams: SearchParams }) {
  const user = await requireUser("/account");
  const params = await searchParams;
  const { data: memberships, error } = await listMyActiveMemberships(user.id);

  return (
    <>
      <SiteHeader />
      <main className="mx-auto max-w-5xl space-y-8 px-6 py-12">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-emerald-950">Your account</h1>
            <p className="mt-1 text-sm text-slate-600">
              Signed in as <strong>{user.email ?? "unknown email"}</strong>
            </p>
          </div>
          <SignOutButton />
        </div>

        {params.signOutError ? (
          <FormAlert tone="error">We could not sign you out. Check your connection and try again.</FormAlert>
        ) : null}

        <section className="rounded-xl border border-emerald-900/10 bg-white p-6">
          <h2 className="text-lg font-semibold text-emerald-950">Your organizations</h2>
          {error ? (
            <div className="mt-4">
              <FormAlert tone="error">Your organizations could not be loaded. Refresh the page to try again.</FormAlert>
            </div>
          ) : !memberships || memberships.length === 0 ? (
            <p className="mt-3 text-sm text-slate-600">
              You are not a member of any organization yet. Creating and joining organizations will be available
              soon.
            </p>
          ) : (
            <ul className="mt-4 divide-y divide-slate-100">
              {memberships.map((membership) => (
                <li key={membership.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <span className="font-medium text-slate-900">{membership.organization?.name ?? "Organization"}</span>
                  <span className="flex gap-2 text-xs">
                    <span className="rounded-full bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-900 capitalize">
                      {membership.role}
                    </span>
                    <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-700">
                      {VERIFICATION_LABELS[membership.organization?.verification_status ?? "unverified"]}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </>
  );
}
