import Link from "next/link";
export function SiteHeader() {
  return <header className="border-b border-emerald-900/10 bg-white/80 px-6 py-5">
    <nav className="mx-auto flex max-w-5xl items-center justify-between" aria-label="Main">
      <Link href="/" className="text-xl font-bold tracking-tight text-emerald-950">TraceAfrica<span className="text-amber-600">.</span></Link>
      <div className="flex items-center gap-4">
        <span className="hidden rounded-full border border-emerald-200 px-3 py-1 text-xs text-emerald-800 sm:inline">Hackathon foundation · Devnet</span>
        <Link href="/login" className="text-sm font-semibold text-emerald-900 hover:text-emerald-700">Sign in</Link>
      </div>
    </nav>
  </header>;
}
