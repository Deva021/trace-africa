import Image from "next/image";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { Eyebrow } from "@/components/ui/eyebrow";
import { Reveal } from "@/components/ui/reveal";
import {
  CommodityTemplateShowcase,
  FaqAccordion,
} from "@/components/shared/landing-interactive";
import { FoundationShowcase } from "@/components/shared/foundation-showcase";
import { getAuthenticatedUser } from "@/features/auth/server/session";
import { PROGRAM_ID } from "@/lib/solana/config";
import { platformConfigPda } from "@/lib/solana/pda";

const WORKFLOW_STEPS = [
  {
    step: "STEP 01",
    title: "Onboard & Bind Authority",
    detail:
      "Create a multi-tenant workspace, assign Owner, Editor, or Viewer roles, submit business documents for platform review, and cryptographically bind a Solana authority wallet.",
    previewLabel: "Tenancy & Identity",
    previewRows: [
      { k: "Workspace Isolation", v: "PostgreSQL RLS" },
      { k: "Authority Check", v: "Ed25519 Challenge" },
      { k: "Commercial Gate", v: "Admin Reviewed" },
    ],
  },
  {
    step: "STEP 02",
    title: "Anchor & Transform 2 → 1",
    detail:
      "Draft source lots with private supplier records, compute deterministic SHA-256 commitments on Solana Devnet, and combine two complete lots into one derived batch.",
    previewLabel: "Lineage Rule",
    previewRows: [
      { k: "Input Lots A + B", v: "Consumed Atomically" },
      { k: "Output Batch C", v: "Parents Preserved" },
      { k: "Corrections", v: "Append-Only + Flagged" },
    ],
  },
  {
    step: "STEP 03",
    title: "Settle & Publish Passport",
    detail:
      "Lock fixed sale terms, settle via Devnet SOL or admin-attested bank reference, transfer custody bilaterally, and share a zero-crypto QR passport for global buyers.",
    previewLabel: "Verification Output",
    previewRows: [
      { k: "Payment Rails", v: "SOL or Attested Bank" },
      { k: "Custody Transfer", v: "Receiver Wallet Signs" },
      { k: "Public Route", v: "/p/[batchId] + QR" },
    ],
  },
] as const;

const STAKEHOLDERS = [
  {
    role: "Cooperatives & Collectors",
    detail:
      "Record incoming harvests and attach supporting local receipts without requiring individual farmers to maintain accounts or crypto wallets.",
  },
  {
    role: "Processors & Exporters",
    detail:
      "Blend or hull pairs of source lots into export-grade batches while keeping cryptographic pointers back to every origin declaration.",
  },
  {
    role: "Importers & Buyers",
    detail:
      "Verify seller status, lock immutable delivery terms, settle in SOL or attested bank wire, and accept custody only after inspecting commitments.",
  },
  {
    role: "Consumers & Auditors",
    detail:
      "Scan any QR passport on mobile to inspect sanitized lineage, custody handoffs, and SHA-256 hash matches against Solana Devnet.",
  },
] as const;

const COMPARISON_ROWS = [
  {
    feature: "Multi-tenant data isolation",
    legacy: "Shared spreadsheets & emailed PDFs",
    traceafrica: "Row-Level Security per organization & role",
  },
  {
    feature: "Processing & blending lineage",
    legacy: "Origin lost once lots are mixed at mills",
    traceafrica: "Atomic 2-to-1 transformation with parent links",
  },
  {
    feature: "Custody handoff verification",
    legacy: "Unilateral delivery claims or paper bills",
    traceafrica: "Bilateral signature required by receiving wallet",
  },
  {
    feature: "Payment-gated release",
    legacy: "Manual reconciliation across disconnected tools",
    traceafrica: "Atomic SOL payment or admin-attested wire gate",
  },
  {
    feature: "End-consumer verification",
    legacy: "Marketing stickers with no audit trail",
    traceafrica: "Live SHA-256 recomputed public QR passport",
  },
] as const;

export default async function HomePage() {
  const user = await getAuthenticatedUser();
  const programId = PROGRAM_ID.toBase58();
  const configPda = platformConfigPda(PROGRAM_ID).toBase58();

  return (
    <div className="divide-y divide-[#DDD5C3]">
      {/* 1. HERO SECTION */}
      <section className="px-4 pt-12 pb-14 sm:px-8 sm:pt-16 sm:pb-18 lg:px-12 lg:pt-20 lg:pb-20">
        <div className="mx-auto max-w-3xl text-center">
          <div className="ta-enter flex justify-center">
            <Eyebrow tone="copper">From African Origin to Global Verification</Eyebrow>
          </div>

          <h1 className="ta-enter-d1 mt-6 text-4xl font-medium tracking-[-0.035em] text-[#202725] sm:text-5xl lg:text-[62px] lg:leading-[1.06]">
            Every exported commodity carries an auditable lineage.
          </h1>

          <p className="ta-enter-d2 mx-auto mt-5 max-w-2xl text-base leading-relaxed text-[#4F5A56] sm:text-lg">
            TraceAfrica connects cooperatives, processors, exporters, and international buyers on a
            multi-tenant traceability platform backed by Solana commitments and private Supabase storage.
          </p>

          <div className="ta-enter-d3 mt-8 flex flex-wrap items-center justify-center gap-3">
            <Link
              href={user ? "/account" : "/register"}
              className={buttonVariants({
                variant: "primary",
                size: "lg",
                className:
                  "h-11 px-6 font-mono text-xs uppercase tracking-[0.08em]",
              })}
            >
              {user ? "Open Workspace" : "Create Organization"}
            </Link>
            <Link
              href="/#architecture"
              className={buttonVariants({
                variant: "outline",
                size: "lg",
                className:
                  "h-11 border-[#D4CCB8] bg-[#EFE9DA] px-6 font-mono text-xs uppercase tracking-[0.08em] text-[#202725] hover:bg-[#E4DCC9]",
              })}
            >
              Explore Architecture
            </Link>
          </div>
        </div>

        {/* Atmospheric Dark Showcase Frame holding original editorial origin photography */}
        <div className="ta-enter-d3 mx-auto mt-12 max-w-5xl">
          <div className="ta-dark-stage overflow-hidden rounded-2xl border border-[#234A4E] p-3 shadow-[0_24px_64px_rgba(20,48,51,0.22)] sm:p-5 lg:p-6">
            <div className="overflow-hidden rounded-xl border border-[#2D5D62] bg-[#0F2628]">
              <div className="aspect-[16/9] w-full overflow-hidden bg-[#0F2628]">
                <Image
                  src="/brand/hero-origin.jpg"
                  alt="Specialty green and parchment coffee beans in natural woven export sacks beside fresh harvested coffee cherries on a highland sorting table"
                  width={1376}
                  height={768}
                  className="block h-full w-full object-cover object-center"
                  unoptimized
                  priority
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#234A4E] bg-[#143033]/95 px-4 py-3 text-xs text-[#F7F3E9]/85 sm:px-6">
                <span className="inline-flex items-center gap-2 font-mono">
                  <span aria-hidden="true" className="h-1.5 w-1.5 rounded-[1px] bg-[#C4965A]" />
                  Solana Devnet Program: {programId.slice(0, 8)}…{programId.slice(-6)}
                </span>
                <span className="font-mono text-[11px] text-[#C4965A]">
                  Anchor · Supabase RLS · Public Passports
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. ARCHITECTURAL PILLARS (4-column flush hairline strip) */}
      <section aria-label="Core architectural guarantees" className="bg-[#FCFBF7]">
        <div className="grid divide-y divide-[#DDD5C3] sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
          <Reveal className="ta-dark-stage flex flex-col justify-between p-6 text-[#F7F3E9] sm:border-r sm:border-b sm:border-[#DDD5C3] lg:border-r-0 lg:border-b-0 sm:p-7">
            <p className="font-mono text-3xl font-medium tracking-[-0.03em] text-[#F7F3E9] sm:text-4xl">
              2 → 1
            </p>
            <div className="mt-4">
              <p className="text-sm font-semibold text-[#C4965A]">Atomic Lineage</p>
              <p className="mt-1 text-xs leading-relaxed text-[#F7F3E9]/75">
                Two complete source lots consumed in one Solana transaction to mint a derived lot.
              </p>
            </div>
          </Reveal>

          <Reveal delayMs={60} className="flex flex-col justify-between bg-[#FCFBF7] p-6 sm:border-b sm:border-[#DDD5C3] lg:border-b-0 sm:p-7">
            <p className="font-mono text-3xl font-medium tracking-[-0.03em] text-[#202725] sm:text-4xl">
              SHA-256
            </p>
            <div className="mt-4">
              <p className="text-sm font-semibold text-[#143D32]">Tamper Detection</p>
              <p className="mt-1 text-xs leading-relaxed text-[#4F5A56]">
                Canonical record hashes stored on-chain and recomputed live on every passport load.
              </p>
            </div>
          </Reveal>

          <Reveal delayMs={120} className="flex flex-col justify-between bg-[#143D32] p-6 text-[#F7F3E9] sm:border-r sm:border-[#DDD5C3] lg:border-r-0 sm:p-7">
            <p className="font-mono text-3xl font-medium tracking-[-0.03em] text-[#F7F3E9] sm:text-4xl">
              SOL + Bank
            </p>
            <div className="mt-4">
              <p className="text-sm font-semibold text-[#C4965A]">Payment-Gated Custody</p>
              <p className="mt-1 text-xs leading-relaxed text-[#F7F3E9]/80">
                Commercial handoff unlocks only after atomic SOL settlement or audited bank attestation.
              </p>
            </div>
          </Reveal>

          <Reveal delayMs={180} className="flex flex-col justify-between bg-[#FCFBF7] p-6 sm:p-7">
            <p className="font-mono text-3xl font-medium tracking-[-0.03em] text-[#202725] sm:text-4xl">
              No Wallet
            </p>
            <div className="mt-4">
              <p className="text-sm font-semibold text-[#143D32]">Public QR Passports</p>
              <p className="mt-1 text-xs leading-relaxed text-[#4F5A56]">
                Consumers and retail buyers inspect verified provenance on mobile without crypto accounts.
              </p>
            </div>
          </Reveal>
        </div>
      </section>

      {/* 3. CORE CAPABILITIES BENTO GRID */}
      <section id="architecture" className="py-14 sm:py-18 lg:py-20">
        <div className="mx-auto max-w-2xl px-6 text-center">
          <Eyebrow tone="copper">Shared Architecture</Eyebrow>
          <h2 className="mt-4 text-3xl font-medium tracking-[-0.03em] text-[#202725] sm:text-4xl">
            How off-chain privacy and on-chain rules work together
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-[#4F5A56] sm:text-base">
            Sensitive supplier contracts and receipts stay protected in Supabase PostgreSQL while
            Solana independently enforces signers, lineage, and payment gates.
          </p>
        </div>

        <div className="mt-12 grid border-y border-[#DDD5C3] md:grid-cols-2">
          {/* Cell 1 */}
          <Reveal className="flex flex-col justify-between border-b border-[#DDD5C3] bg-[#FCFBF7] p-6 sm:p-8 md:border-r">
            <div className="rounded-xl border border-[#EAE4D5] bg-[#F7F3E9] p-5">
              <div className="flex items-center justify-between border-b border-[#DDD5C3] pb-3 font-mono text-xs text-[#4F5A56]">
                <span>TENANT BOUNDARY · RLS</span>
                <span className="text-[#143D32]">ISOLATED</span>
              </div>
              <div className="mt-3.5 grid grid-cols-3 gap-2 text-center font-mono text-xs">
                <div className="rounded-md border border-[#143D32] bg-[#143D32] px-2 py-2.5 text-[#F7F3E9]">
                  Owner
                  <span className="mt-0.5 block text-[10px] text-[#C4965A]">Members &amp; Key</span>
                </div>
                <div className="rounded-md border border-[#DDD5C3] bg-white px-2 py-2.5 text-[#202725]">
                  Editor
                  <span className="mt-0.5 block text-[10px] text-[#4F5A56]">Lots &amp; Evidence</span>
                </div>
                <div className="rounded-md border border-[#DDD5C3] bg-white px-2 py-2.5 text-[#202725]">
                  Viewer
                  <span className="mt-0.5 block text-[10px] text-[#4F5A56]">Read Only</span>
                </div>
              </div>
            </div>
            <div className="mt-6">
              <h3 className="text-lg font-semibold tracking-[-0.02em] text-[#202725]">
                Multi-Tenant Organization Workspaces
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#4F5A56]">
                Each cooperative, processor, or importer operates in an isolated workspace. Web roles
                never grant cryptographic authority—every chain action validates the bound Solana wallet.
              </p>
            </div>
          </Reveal>

          {/* Cell 2 */}
          <Reveal delayMs={80} className="flex flex-col justify-between border-b border-[#DDD5C3] bg-[#FCFBF7] p-6 sm:p-8">
            <div className="rounded-xl border border-[#EAE4D5] bg-[#F7F3E9] p-5">
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="rounded-md border border-[#DDD5C3] bg-white p-3">
                  <span className="font-mono text-[10px] uppercase text-[#4F5A56]">Source Lot A</span>
                  <p className="mt-1 font-semibold text-[#202725]">Jimma Washed</p>
                  <p className="font-mono text-[#143D32]">600 kg · Consumed</p>
                </div>
                <div className="rounded-md border border-[#DDD5C3] bg-white p-3">
                  <span className="font-mono text-[10px] uppercase text-[#4F5A56]">Source Lot B</span>
                  <p className="mt-1 font-semibold text-[#202725]">Sidama Natural</p>
                  <p className="font-mono text-[#143D32]">400 kg · Consumed</p>
                </div>
              </div>
              <div className="mt-3 flex items-center justify-between rounded-md border border-[#143D32]/30 bg-[#EAF4EF] px-3.5 py-2.5 text-xs">
                <span className="font-semibold text-[#143D32]">Output Batch C · 950 kg</span>
                <span className="font-mono text-[#143D32]">Parents: [A, B]</span>
              </div>
            </div>
            <div className="mt-6">
              <h3 className="text-lg font-semibold tracking-[-0.02em] text-[#202725]">
                Preserved Two-Input Batch Lineage
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#4F5A56]">
                Transformations atomically consume two available lots in a single Solana transaction,
                eliminating double-counting while retaining permanent parent pointers for downstream buyers.
              </p>
            </div>
          </Reveal>

          {/* Cell 3 */}
          <Reveal delayMs={60} className="flex flex-col justify-between border-b border-[#DDD5C3] bg-[#FCFBF7] p-6 sm:p-8 md:border-r md:border-b-0">
            <div className="rounded-xl border border-[#EAE4D5] bg-[#F7F3E9] p-5">
              <div className="space-y-2.5 text-xs">
                <div className="flex items-center justify-between rounded-md border border-[#DDD5C3] bg-white px-3.5 py-2.5">
                  <span className="font-medium text-[#202725]">1. Sale Terms Locked</span>
                  <span className="font-mono text-[#8C6330]">terms_hash</span>
                </div>
                <div className="flex items-center justify-between rounded-md border border-[#DDD5C3] bg-white px-3.5 py-2.5">
                  <span className="font-medium text-[#202725]">2. Payment Confirmed</span>
                  <span className="font-mono text-[#143D32]">SOL / Attested Wire</span>
                </div>
                <div className="flex items-center justify-between rounded-md border border-[#143D32] bg-[#143D32] px-3.5 py-2.5 text-[#F7F3E9]">
                  <span className="font-medium">3. Buyer Signs Custody</span>
                  <span className="font-mono text-[#C4965A]">Transfer Complete</span>
                </div>
              </div>
            </div>
            <div className="mt-6">
              <h3 className="text-lg font-semibold tracking-[-0.02em] text-[#202725]">
                Bilateral Custody &amp; Commercial Settlements
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#4F5A56]">
                Custody never changes unilaterally. Receiving organizations explicitly sign acceptance, and
                commercial sales enforce verified payment before custody can settle on-chain.
              </p>
            </div>
          </Reveal>

          {/* Cell 4 */}
          <Reveal delayMs={120} className="flex flex-col justify-between bg-[#FCFBF7] p-6 sm:p-8">
            <div className="rounded-xl border border-[#EAE4D5] bg-[#F7F3E9] p-5">
              <div className="grid gap-2 text-xs sm:grid-cols-2">
                <div className="rounded-md border border-[#DFCCA8] bg-[#FBF4E6] p-3 text-[#8C6330]">
                  <span className="font-mono text-[10px] uppercase">Tier 01</span>
                  <p className="mt-1 font-semibold">Organization-Declared</p>
                </div>
                <div className="rounded-md border border-[#B6D4C9] bg-[#EAF4EF] p-3 text-[#143D32]">
                  <span className="font-mono text-[10px] uppercase">Tier 02</span>
                  <p className="mt-1 font-semibold">Platform-Verified Org</p>
                </div>
                <div className="rounded-md border border-[#9EC9B8] bg-[#E2F1EA] p-3 text-[#143D32]">
                  <span className="font-mono text-[10px] uppercase">Tier 03</span>
                  <p className="mt-1 font-semibold">SHA-256 Chain Match</p>
                </div>
                <div className="rounded-md border border-[#DDD5C3] bg-white p-3 text-[#202725]">
                  <span className="font-mono text-[10px] uppercase text-[#4F5A56]">Tier 04</span>
                  <p className="mt-1 font-semibold">Reviewed Evidence</p>
                </div>
              </div>
            </div>
            <div className="mt-6">
              <h3 className="text-lg font-semibold tracking-[-0.02em] text-[#202725]">
                Truth in Labeling Without Conflation
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#4F5A56]">
                Passports clearly separate cryptographic record integrity from business identity review and
                independent physical evidence—never overclaiming what a blockchain hash proves.
              </p>
            </div>
          </Reveal>
        </div>
      </section>

      {/* 4. THREE-STEP WORKFLOW */}
      <section id="workflow" className="bg-[#FCFBF7] pt-14 sm:pt-18 lg:pt-20">
        <div className="mx-auto max-w-2xl px-6 text-center">
          <Eyebrow tone="copper">How It Works</Eyebrow>
          <h2 className="mt-4 text-3xl font-medium tracking-[-0.03em] text-[#202725] sm:text-4xl">
            From intake declaration to global verification
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-[#4F5A56] sm:text-base">
            Designed for real agricultural and mineral export operations—preserving business privacy while
            making provenance auditable.
          </p>
        </div>

        <div className="mt-12 grid divide-y divide-[#DDD5C3] border-t border-[#DDD5C3] lg:grid-cols-3 lg:divide-x lg:divide-y-0">
          {WORKFLOW_STEPS.map((item, idx) => (
            <Reveal key={item.step} delayMs={idx * 70} className="flex flex-col justify-between p-6 sm:p-8">
              <div>
                <Eyebrow tone="copper">{item.step}</Eyebrow>
                <h3 className="mt-4 text-xl font-semibold tracking-[-0.02em] text-[#202725]">
                  {item.title}
                </h3>

                <div className="mt-5 rounded-xl border border-[#EAE4D5] bg-[#F7F3E9] p-4">
                  <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-[#4F5A56]">
                    {item.previewLabel}
                  </p>
                  <div className="mt-3 space-y-2">
                    {item.previewRows.map((row) => (
                      <div
                        key={row.k}
                        className="flex items-center justify-between rounded-md border border-[#DDD5C3] bg-white px-3 py-2 text-xs"
                      >
                        <span className="text-[#4F5A56]">{row.k}</span>
                        <span className="font-mono font-medium text-[#143D32]">{row.v}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <p className="mt-6 text-sm leading-relaxed text-[#4F5A56]">{item.detail}</p>
            </Reveal>
          ))}
        </div>
      </section>

      {/* 5. COMMODITY TEMPLATES (Interactive Showcase) */}
      <section id="commodities" className="pt-14 sm:pt-18 lg:pt-20">
        <div className="mx-auto max-w-2xl px-6 pb-12 text-center">
          <Eyebrow tone="copper">Commodity-Independent Engine</Eyebrow>
          <h2 className="mt-4 text-3xl font-medium tracking-[-0.03em] text-[#202725] sm:text-4xl">
            One traceability core, tailored category templates
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-[#4F5A56] sm:text-base">
            Select a commodity template to inspect how structured metadata, units, and private evidence
            map onto TraceAfrica&apos;s canonical record model.
          </p>
        </div>

        <CommodityTemplateShowcase />
      </section>

      {/* 6. BUILT FOR EVERY PARTICIPANT */}
      <section className="bg-[#FCFBF7] pt-14 sm:pt-18 lg:pt-20">
        <div className="mx-auto max-w-2xl px-6 pb-12 text-center">
          <Eyebrow tone="copper">Built For Trade</Eyebrow>
          <h2 className="mt-4 text-3xl font-medium tracking-[-0.03em] text-[#202725] sm:text-4xl">
            Built for every participant in the export chain
          </h2>
        </div>

        <div className="grid divide-y divide-[#DDD5C3] border-t border-[#DDD5C3] sm:grid-cols-2 lg:grid-cols-4 lg:divide-x lg:divide-y-0">
          {STAKEHOLDERS.map((s, i) => (
            <Reveal key={s.role} delayMs={i * 50} className="p-6 sm:border-r sm:border-[#DDD5C3] lg:border-r-0 sm:p-7">
              <span className="font-mono text-xs font-medium text-[#C4965A]">
                0{i + 1}
              </span>
              <h3 className="mt-3 text-base font-semibold tracking-[-0.02em] text-[#202725]">
                {s.role}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#4F5A56]">{s.detail}</p>
            </Reveal>
          ))}
        </div>
      </section>

      {/* 7. COMPARISON TABLE */}
      <section className="py-14 sm:py-18 lg:py-20">
        <div className="mx-auto max-w-2xl px-6 text-center">
          <Eyebrow tone="copper">Comparison</Eyebrow>
          <h2 className="mt-4 text-3xl font-medium tracking-[-0.03em] text-[#202725] sm:text-4xl">
            Structured proof vs. fragmented spreadsheets
          </h2>
        </div>

        <div className="mx-auto mt-10 max-w-4xl px-4 sm:px-6">
          <div className="overflow-x-auto rounded-xl border border-[#DDD5C3] bg-[#FCFBF7]">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[#DDD5C3] bg-[#F2ECE0] font-mono text-[11px] uppercase tracking-[0.08em] text-[#4F5A56]">
                  <th className="px-5 py-3.5 font-medium">Capability</th>
                  <th className="px-5 py-3.5 font-medium">Paper &amp; Spreadsheets</th>
                  <th className="px-5 py-3.5 font-medium text-[#143D32]">TraceAfrica</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAE4D5]">
                {COMPARISON_ROWS.map((row) => (
                  <tr key={row.feature} className="transition-colors hover:bg-[#F7F3E9]/60">
                    <td className="px-5 py-4 font-medium text-[#202725]">{row.feature}</td>
                    <td className="px-5 py-4 text-[#66726E]">{row.legacy}</td>
                    <td className="px-5 py-4 font-medium text-[#143D32]">
                      <span className="inline-flex items-center gap-2">
                        <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-[1px] bg-[#143D32]" />
                        <span>{row.traceafrica}</span>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* 8. UI & CHAIN STATES PREVIEW */}
      <section className="bg-[#FCFBF7] px-4 py-14 sm:px-8 sm:py-18 lg:px-12">
        <div className="mx-auto max-w-5xl">
          <FoundationShowcase programId={programId} platformConfigPda={configPda} />
        </div>
      </section>

      {/* 9. FAQ */}
      <section id="faq" className="pt-14 sm:pt-18 lg:pt-20">
        <div className="mx-auto max-w-2xl px-6 pb-10 text-center">
          <Eyebrow tone="copper">FAQ</Eyebrow>
          <h2 className="mt-4 text-3xl font-medium tracking-[-0.03em] text-[#202725] sm:text-4xl">
            Common questions about TraceAfrica
          </h2>
        </div>

        <div className="mx-auto max-w-4xl border-x border-[#DDD5C3]">
          <FaqAccordion />
        </div>
      </section>

      {/* 10. CLOSING CTA BANNER (Contained cleanly inside architectural rails) */}
      <section className="px-4 py-10 sm:px-8 sm:py-14 lg:px-10">
        <div className="ta-dark-stage overflow-hidden rounded-2xl border border-[#234A4E] px-6 py-14 text-center text-[#F7F3E9] shadow-[0_20px_56px_rgba(20,48,51,0.16)] sm:px-10 sm:py-16">
          <div className="mx-auto max-w-2xl space-y-6">
            <div className="flex justify-center">
              <Eyebrow surface="dark" tone="copper">
                Get Started
              </Eyebrow>
            </div>
            <h2 className="text-3xl font-medium tracking-[-0.03em] text-[#F7F3E9] sm:text-4xl">
              Build verifiable commodity provenance for your organization
            </h2>
            <p className="text-sm leading-relaxed text-[#F7F3E9]/75 sm:text-base">
              Register an account, create your cooperative or exporter workspace, and anchor your first
              source lot on Solana Devnet.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              <Link
                href={user ? "/account" : "/register"}
                className={buttonVariants({
                  size: "lg",
                  className:
                    "h-11 bg-[#C4965A] px-6 font-mono text-xs font-semibold uppercase tracking-[0.08em] text-[#143033] border-[#C4965A] hover:bg-[#D5A76B]",
                })}
              >
                {user ? "Go to Workspace" : "Create Account"}
              </Link>
              <Link
                href="/login"
                className={buttonVariants({
                  variant: "outline",
                  size: "lg",
                  className:
                    "h-11 border-[#2D5D62] bg-transparent px-6 font-mono text-xs uppercase tracking-[0.08em] text-[#F7F3E9] hover:bg-[#1E4448] hover:border-[#3A757B]",
                })}
              >
                Sign in
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
