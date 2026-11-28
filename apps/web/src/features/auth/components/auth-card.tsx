import { PublicShell } from "@/components/layouts/public-shell";

export function AuthCard({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <PublicShell>
      <div className="mx-auto flex max-w-5xl justify-center px-6 py-16">
        <section className="w-full max-w-md rounded-2xl border border-[#dce4e0] bg-white p-8 shadow-sm">
          <h1 className="text-2xl font-bold tracking-tight text-[#102325]">{title}</h1>
          <p className="mt-2 mb-6 text-sm text-[#4a5d5e]">{subtitle}</p>
          {children}
        </section>
      </div>
    </PublicShell>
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
