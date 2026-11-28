import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { FoundationShowcase } from "@/components/shared/foundation-showcase";
import { PROGRAM_ID } from "@/lib/solana/config";
import { platformConfigPda } from "@/lib/solana/pda";

const PIPELINE_STEPS = [
  {
    step: "01",
    title: "Business App",
    subtitle: "Next.js + Supabase",
    detail:
      "Organizations draft source lots, attach private evidence, and propose transformations or sales.",
  },
  {
    step: "02",
    title: "Wallet Approval",
    subtitle: "Authorized Signer",
    detail:
      "A bound organizational Solana wallet signs only after reviewing exact batch, terms, and destination.",
  },
  {
    step: "03",
    title: "Solana Program",
    subtitle: "Rules + Commitments",
    detail:
      "Anchor enforces two-input consumption, custody locks, and payment-gated handoffs on Devnet.",
  },
  {
    step: "04",
    title: "Public Passport",
    subtitle: "QR Provenance",
    detail:
      "Buyers scan a QR code to inspect sanitized lineage and verification status without owning crypto.",
  },
] as const;

const COMMODITY_TEMPLATES = [
  {
    name: "Ethiopian Coffee",
    region: "Jimma · Sidama · Yirgacheffe",
    fields: "Variety, processing method, grade, harvest season",
    tone: "available" as const,
  },
  {
    name: "Ethiopian Sesame",
    region: "Humera · Metema",
    fields: "Moisture, variety, grade, collection season",
    tone: "ochre" as const,
  },
  {
    name: "Minerals & Gemstones",
    region: "Welo · Shakiso",
    fields: "Material type, claimed extraction region, weight, assay",
    tone: "neutral" as const,
  },
] as const;

export default function HomePage() {
  return (
    <div className="space-y-16 pb-16">
      <section className="trace-rings-bg border-b border-[#dce4e0] bg-[#102325] text-white">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:py-20">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#4ade80]/30 bg-[#143033] px-3 py-1 text-xs font-medium text-[#4ade80]">
            <span>Verifiable origin · Shared custody · Trusted trade</span>
          </div>
          <h1 className="mt-5 max-w-3xl text-4xl font-bold tracking-tight text-white sm:text-5xl">
            Every exported commodity carries an auditable lineage.
          </h1>
          <p className="mt-5 max-w-2xl text-base leading-7 text-[#cbd5e1] sm:text-lg">
            TraceAfrica connects cooperatives, processors, exporters, and
            importers on a multi-tenant traceability network backed by Solana
            Devnet commitments and privacy-first Supabase storage.
          </p>

          <div className="mt-8 rounded-xl border border-[#0d6e52]/40 bg-[#143033]/90 p-4 text-sm text-[#f7efe3]">
            <strong className="font-semibold text-[#4ade80]">
              Foundation status:
            </strong>{" "}
            Design shells, Supabase auth with tenant isolation, organization verification
            and the TraceAfrica Anchor program on Solana devnet (organization authority
            and platform verification) are in place.
            Lineage, two-party custody, and passports roll out in Tasks 2.1–3.5.
          </div>
        </div>
      </section>

      <section id="workflow" className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="mb-6">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#0d6e52]">
            Shared Architecture
          </p>
          <h2 className="mt-1 text-2xl font-bold tracking-tight text-[#102325]">
            How off-chain data and on-chain rules work together
          </h2>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {PIPELINE_STEPS.map((item) => (
            <Card key={item.step}>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-semibold text-[#0d6e52]">
                    STEP {item.step}
                  </span>
                  <Badge variant="neutral">{item.subtitle}</Badge>
                </div>
                <CardTitle className="mt-1">{item.title}</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-sm leading-6 text-[#4a5d5e]">{item.detail}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      <section id="commodities" className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="mb-6">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#0d6e52]">
            Commodity-Independent Engine
          </p>
          <h2 className="mt-1 text-2xl font-bold tracking-tight text-[#102325]">
            One traceability model, category-specific metadata templates
          </h2>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          {COMMODITY_TEMPLATES.map((commodity) => (
            <Card key={commodity.name}>
              <CardHeader>
                <div className="flex items-center justify-between gap-2">
                  <CardTitle>{commodity.name}</CardTitle>
                  <Badge variant={commodity.tone}>{commodity.region}</Badge>
                </div>
                <CardDescription>Tracked attributes</CardDescription>
              </CardHeader>
              <CardContent>
                <p className="text-sm text-[#36494a]">{commodity.fields}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <FoundationShowcase programId={PROGRAM_ID.toBase58()} platformConfigPda={platformConfigPda(PROGRAM_ID).toBase58()} />
      </div>
    </div>
  );
}
