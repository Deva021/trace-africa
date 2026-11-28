import { SiteHeader } from "@/components/layouts/site-header";

export function AuthCard({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto flex max-w-5xl justify-center px-6 py-16">
        <section className="w-full max-w-md rounded-2xl border border-emerald-900/10 bg-white p-8 shadow-sm">
          <h1 className="text-2xl font-bold tracking-tight text-emerald-950">{title}</h1>
          <p className="mt-2 mb-6 text-sm text-slate-600">{subtitle}</p>
          {children}
        </section>
      </main>
    </>
  );
}

export function SupabaseNotConfigured() {
  return (
    <div role="alert" className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
      Authentication is not configured on this deployment. Developers: copy <code>apps/web/.env.example</code> to{" "}
      <code>apps/web/.env.local</code> and fill in the Supabase URL and publishable key.
    </div>
  );
}
