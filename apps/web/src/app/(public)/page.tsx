import { SiteHeader } from "@/components/layouts/site-header";
export default function HomePage() {
 return <><SiteHeader/><main className="mx-auto max-w-5xl px-6 py-24">
   <p className="mb-4 text-sm font-semibold tracking-widest text-amber-700 uppercase">Origin to consumer</p>
   <h1 className="max-w-3xl text-5xl font-bold tracking-tight text-emerald-950">Every product has a story. Make it verifiable.</h1>
   <p className="mt-7 max-w-2xl text-lg leading-8 text-slate-700">TraceAfrica connects the documented origins, processing, and custody of African exports. We are building the open-source foundation for a shared supply-chain network.</p>
   <div className="mt-10 rounded-xl border border-emerald-200 bg-white p-6 text-sm text-slate-700"><strong>Foundation only:</strong> This page is live, but organization verification, Solana payments, and traceability contracts are not implemented yet. No claims are certified.</div>
 </main></>;
}
