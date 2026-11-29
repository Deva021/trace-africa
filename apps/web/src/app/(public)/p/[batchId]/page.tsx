import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { PassportNodeCard } from "@/features/passports/components/passport-node";
import { loadPassport } from "@/features/passports/server/passport";

export const metadata: Metadata = { title: "Product passport" };
export const dynamic = "force-dynamic";

export default async function PassportPage({ params }: { params: Promise<{ batchId: string }> }) {
  const { batchId } = await params;
  // Only published (non-draft) lots are ever returned; drafts and unknown ids 404.
  const passport = await loadPassport(batchId);
  if (!passport) notFound();

  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  const url = `${proto}://${host}/p/${passport.id}`;
  const qrSvg = await QRCode.toString(url, { type: "svg", margin: 1, errorCorrectionLevel: "M" });

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-8">
      <header className="flex flex-wrap items-start justify-between gap-6">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#0d6e52]">TraceAfrica product passport</p>
          <h1 className="mt-1 break-words text-3xl font-bold tracking-tight text-[#102325]">{passport.name}</h1>
          <p className="mt-2 text-sm text-[#546869]">
            Origins and quantities are declarations by the registering organizations. TraceAfrica independently recomputes
            each lot&apos;s SHA-256 record hash from the published data and compares it to the commitment stored on Solana
            Devnet. A match proves the record has not changed since registration; it does not prove the declaration is true.
          </p>
        </div>
        <figure className="w-36 shrink-0 text-center">
          <div className="rounded-lg border border-[#dce4e0] bg-white p-2" dangerouslySetInnerHTML={{ __html: qrSvg }} />
          <figcaption className="mt-1 break-all text-[10px] text-[#546869]">{url}</figcaption>
        </figure>
      </header>
      <PassportNodeCard node={passport} />
    </div>
  );
}
