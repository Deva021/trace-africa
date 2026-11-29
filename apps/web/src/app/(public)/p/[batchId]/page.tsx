import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { Eyebrow } from "@/components/ui/eyebrow";
import { PassportNodeCard } from "@/features/passports/components/passport-node";
import { loadPassport } from "@/features/passports/server/passport";

export const metadata: Metadata = { title: "Product passport" };
export const dynamic = "force-dynamic";

const SAFE_HOST_RE = /^[a-zA-Z0-9.-]+(?::\d{1,5})?$/;

function resolvePassportBaseUrl(rawHost: string | null, rawProto: string | null): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configured && /^https?:\/\/[a-zA-Z0-9.-]+(?::\d{1,5})?$/.test(configured)) {
    return configured.replace(/\/+$/, "");
  }
  const firstHost = rawHost?.split(",")[0]?.trim() ?? "";
  const host = SAFE_HOST_RE.test(firstHost) ? firstHost : "localhost:3000";
  const firstProto = rawProto?.split(",")[0]?.trim().toLowerCase();
  const proto = firstProto === "http" || firstProto === "https"
    ? firstProto
    : host.startsWith("localhost") || host.startsWith("127.0.0.1")
      ? "http"
      : "https";
  return `${proto}://${host}`;
}

export default async function PassportPage({ params }: { params: Promise<{ batchId: string }> }) {
  const { batchId } = await params;
  // Only published (non-draft) lots are ever returned; drafts and unknown ids 404.
  const passport = await loadPassport(batchId);
  if (!passport) notFound();

  const h = await headers();
  const baseUrl = resolvePassportBaseUrl(h.get("x-forwarded-host") ?? h.get("host"), h.get("x-forwarded-proto"));
  const url = `${baseUrl}/p/${passport.id}`;
  const qrSvg = await QRCode.toString(url, {
    type: "svg",
    margin: 1,
    errorCorrectionLevel: "M",
  });

  return (
    <div className="divide-y divide-[#DDD5C3]">
      <header className="px-4 py-8 sm:px-8 sm:py-10 lg:px-10">
        <div className="mx-auto flex max-w-4xl flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 flex-1 space-y-3">
            <Eyebrow tone="copper">TraceAfrica Public Product Passport</Eyebrow>
            <h1 className="break-words text-3xl font-medium tracking-[-0.03em] text-[#202725] sm:text-4xl">
              {passport.name}
            </h1>
            <p className="font-mono text-xs text-[#4F5A56]">
              Lot Reference: <span className="text-[#202725]">{passport.reference}</span>
            </p>
            <div className="rounded-lg border border-[#DFCCA8] bg-[#FBF4E6] px-4 py-3 text-xs leading-relaxed text-[#8C6330]">
              <strong>Scope of verification:</strong> Origins and quantities are declarations by the
              registering organizations. TraceAfrica independently recomputes each lot&apos;s SHA-256
              record hash from published data and compares it to the commitment stored on Solana
              Devnet. A match proves the record has not changed since registration; it does not
              independently prove physical origin.
            </div>
          </div>

          <figure className="flex w-40 shrink-0 flex-col items-center self-center rounded-xl border border-[#DDD5C3] bg-white p-3 text-center sm:self-start">
            <div className="w-full" dangerouslySetInnerHTML={{ __html: qrSvg }} />
            <figcaption className="mt-2 break-all font-mono text-[9px] leading-tight text-[#4F5A56]">
              {url}
            </figcaption>
          </figure>
        </div>
      </header>

      <section className="px-4 py-8 sm:px-8 lg:px-10">
        <div className="mx-auto max-w-4xl">
          <PassportNodeCard node={passport} />
        </div>
      </section>
    </div>
  );
}
