import Link from "next/link";
export function SiteHeader() {
  return <header className="border-b border-emerald-900/10 bg-white/80 px-6 py-5">
    <nav className="mx-auto flex max-w-5xl items-center justify-between" aria-label="Main">
      <Link href="/" className="text-xl font-bold tracking-tight text-emerald-950">TraceAfrica<span className="text-amber-600">.</span></Link>
      <span className="rounded-full border border-emerald-200 px-3 py-1 text-xs text-emerald-800">Hackathon foundation · Devnet</span>
    </nav>
  </header>;
}
