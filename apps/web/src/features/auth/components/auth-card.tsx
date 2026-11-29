import Link from "next/link";
import { BrandLogo } from "@/components/shared/brand-logo";
import { Eyebrow } from "@/components/ui/eyebrow";

export function AuthCard({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  return (
    <div className="grid min-h-dvh w-full bg-[#F7F3E9] lg:grid-cols-12">
      {/* Standalone Full-Height Brand Panel */}
      <aside className="ta-dark-stage flex flex-col justify-between gap-8 border-b border-[#234A4E] px-5 py-6 text-[#F7F3E9] sm:px-8 sm:py-8 lg:col-span-5 lg:min-h-dvh lg:border-r lg:border-b-0 lg:p-12">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <Link
            href="/"
            className="focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#C4965A]"
          >
            <BrandLogo surface="dark" size="lg" showTagline />
          </Link>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-md border border-[#2A5357] bg-[#143033]/70 px-3 py-1.5 font-mono text-[11px] uppercase tracking-[0.06em] text-[#F7F3E9]/85 transition-colors hover:border-[#C4965A]/60 hover:text-[#F7F3E9]"
          >
            ← Overview
          </Link>
        </div>

        <div className="my-auto max-w-md space-y-4 py-2 lg:py-8">
          <Eyebrow surface="dark" tone="copper">
            Multi-Tenant Workspace
          </Eyebrow>
          <h2 className="text-2xl font-medium tracking-[-0.03em] text-[#F7F3E9] sm:text-3xl lg:text-4xl lg:leading-[1.12]">
            From African origin to global verification.
          </h2>
          <p className="text-sm leading-relaxed text-[#F7F3E9]/75 sm:text-base">
            Access your cooperative, processor, or importer workspace. Private commercial files stay
            isolated per organization; on-chain steps require your bound Solana signing wallet.
          </p>
        </div>

        <div className="hidden space-y-2.5 border-t border-[#234A4E] pt-5 font-mono text-[11px] text-[#F7F3E9]/80 sm:block">
          <div className="flex items-center justify-between gap-3">
            <span className="text-[#F7F3E9]/60">Identity</span>
            <span>Supabase Auth · Cookie Session</span>
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-[#F7F3E9]/60">Tenant Isolation</span>
            <span>PostgreSQL Row-Level Security</span>
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-[#F7F3E9]/60">On-Chain Authority</span>
            <span className="text-[#C4965A]">Solana Devnet Signer</span>
          </div>
        </div>
      </aside>

      {/* Full-Height Centered Form Canvas */}
      <main className="flex flex-1 flex-col items-center justify-center bg-[#F7F3E9] px-4 py-8 sm:px-8 sm:py-12 lg:col-span-7 lg:px-16">
        <section className="ta-enter w-full max-w-md rounded-2xl border border-[#DDD5C3] bg-[#FCFBF7] p-6 shadow-[0_18px_48px_rgba(20,48,51,0.07)] sm:p-9">
          <header className="mb-7 border-b border-[#EAE4D5] pb-5">
            <h1 className="text-2xl font-medium tracking-[-0.03em] text-[#202725] sm:text-3xl">
              {title}
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-[#4F5A56]">{subtitle}</p>
          </header>
          {children}
        </section>

        <p className="mt-6 text-center font-mono text-[11px] uppercase tracking-[0.06em] text-[#66726E]">
          TraceAfrica · Tenant-isolated credentials · Solana Devnet
        </p>
      </main>
    </div>
  );
}

export function SupabaseNotConfigured() {
  return (
    <div
      role="alert"
      className="rounded-lg border border-[#DFCCA8] bg-[#FBF4E6] px-4 py-3 text-sm text-[#8C6330]"
    >
      Authentication is not configured on this deployment. Developers: copy{" "}
      <code className="font-mono text-xs">apps/web/.env.example</code> to{" "}
      <code className="font-mono text-xs">apps/web/.env.local</code> and fill in the Supabase URL and
      publishable key.
    </div>
  );
}
