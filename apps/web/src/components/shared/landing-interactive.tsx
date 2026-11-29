"use client";

import * as React from "react";
import { cn } from "@/lib/cn";
import { Badge } from "@/components/ui/badge";
import { Eyebrow } from "@/components/ui/eyebrow";

interface CommoditySpec {
  id: string;
  name: string;
  status: string;
  statusVariant: "available" | "ochre" | "neutral";
  regions: string;
  summary: string;
  units: string;
  fields: ReadonlyArray<{ label: string; value: string }>;
  privacyNote: string;
}

const COMMODITY_SPECS: readonly CommoditySpec[] = [
  {
    id: "coffee",
    name: "Coffee (Arabica & Robusta)",
    status: "Active Engine",
    statusVariant: "available",
    regions: "Jimma · Sidama · Yirgacheffe",
    summary:
      "Capture cherry, parchment, or green bean intake from washing stations and cooperatives, preserve wet/dry processing notes, and blend two verified lots into export containers.",
    units: "kg, g, t, lb",
    fields: [
      { label: "Form & Processing", value: "Green · Washed / Natural / Honey" },
      { label: "Origin Attributes", value: "Country, Region, Locality, Altitude (m)" },
      { label: "Harvest Context", value: "Harvest year, Species, Variety, Grade" },
      { label: "Declared Claims", value: "Cooperative sources & private certificates" },
    ],
    privacyNote:
      "Farmer names, weighing slips, and purchase invoices remain private in RLS-protected storage.",
  },
  {
    id: "minerals",
    name: "Minerals & Gemstones",
    status: "Active Engine",
    statusVariant: "available",
    regions: "Welo · Shakiso · Regional Mines",
    summary:
      "Track rough or cut stones, concentrates, and precious metals using the exact same canonical hashing and two-party custody rules as agricultural exports.",
    units: "g, kg, ct",
    fields: [
      { label: "Material & Form", value: "Opal, Gold, Tantalum · Rough / Cut / Ingot" },
      { label: "Purity & Assay", value: "Laboratory reference, date, result summary" },
      { label: "Compliance Ref", value: "License reference (organization-declared)" },
      { label: "Custody Lock", value: "Solana transfer lock until buyer acceptance" },
    ],
    privacyNote:
      "Sensitive extraction coordinates and assay PDFs are hash-committed without public exposure.",
  },
  {
    id: "sesame",
    name: "Oilseeds & Sesame",
    status: "Schema Extensible",
    statusVariant: "ochre",
    regions: "Humera · Metema",
    summary:
      "Designed for multi-origin agricultural aggregation using category-specific metadata validation while reusing shared Solana batch accounts and QR passports.",
    units: "kg, t",
    fields: [
      { label: "Quality Metrics", value: "Moisture %, oil content, purity grade" },
      { label: "Aggregation", value: "2-to-1 hulling & cleaning batch lineage" },
      { label: "Settlement", value: "Devnet SOL atomic transfer or attested bank wire" },
      { label: "Passport", value: "Sanitized public origin & custody timeline" },
    ],
    privacyNote:
      "All commodity templates share one audited Rust program and deterministic SHA-256 canonicalizer.",
  },
];

export function CommodityTemplateShowcase() {
  const [activeId, setActiveId] = React.useState<string>("coffee");
  const active = COMMODITY_SPECS.find((c) => c.id === activeId) ?? COMMODITY_SPECS[0];

  return (
    <div className="grid border-t border-[#DDD5C3] lg:grid-cols-12">
      <div className="divide-y divide-[#DDD5C3] border-b border-[#DDD5C3] lg:col-span-5 lg:border-r lg:border-b-0">
        {COMMODITY_SPECS.map((item) => {
          const selected = item.id === active.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveId(item.id)}
              aria-pressed={selected}
              className={cn(
                "flex w-full flex-col items-start gap-2 px-6 py-6 text-left transition-colors duration-200 sm:px-8",
                selected
                  ? "bg-[#FCFBF7]"
                  : "bg-[#F7F3E9] hover:bg-[#EFE9DA]/60",
              )}
            >
              <div className="flex w-full items-center justify-between gap-3">
                <span className="flex items-center gap-2.5">
                  <span
                    aria-hidden="true"
                    className={cn(
                      "h-2 w-2 rounded-[1px] transition-colors",
                      selected ? "bg-[#C4965A]" : "bg-[#C8BEA8]",
                    )}
                  />
                  <span className="text-base font-semibold tracking-[-0.02em] text-[#202725]">
                    {item.name}
                  </span>
                </span>
                <Badge variant={item.statusVariant}>{item.status}</Badge>
              </div>
              <p className="pl-4.5 font-mono text-xs text-[#4F5A56]">{item.regions}</p>
              {selected ? (
                <p className="mt-1 pl-4.5 text-sm leading-relaxed text-[#4F5A56]">
                  {item.summary}
                </p>
              ) : null}
            </button>
          );
        })}
      </div>

      <div className="ta-dark-stage flex flex-col justify-between p-6 text-[#F7F3E9] sm:p-8 lg:col-span-7 lg:p-10">
        <div className="rounded-xl border border-[#2A5357] bg-[#FCFBF7] p-5 text-[#202725] shadow-[0_18px_48px_rgba(10,28,30,0.35)] sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EAE4D5] pb-4">
            <div>
              <Eyebrow tone="forest">{active.regions}</Eyebrow>
              <h3 className="mt-2.5 text-lg font-semibold tracking-[-0.02em] text-[#202725]">
                {active.name}
              </h3>
            </div>
            <span className="rounded-sm border border-[#DDD5C3] bg-[#F7F3E9] px-2.5 py-1 font-mono text-[11px] text-[#4F5A56]">
              Units: {active.units}
            </span>
          </div>

          <dl className="mt-4 grid gap-3 sm:grid-cols-2">
            {active.fields.map((field) => (
              <div
                key={field.label}
                className="rounded-lg border border-[#EAE4D5] bg-[#F7F3E9]/55 p-3"
              >
                <dt className="font-mono text-[10px] uppercase tracking-[0.08em] text-[#4F5A56]">
                  {field.label}
                </dt>
                <dd className="mt-1 text-sm font-medium text-[#202725]">{field.value}</dd>
              </div>
            ))}
          </dl>

          <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-[#DFCCA8] bg-[#FBF4E6] px-3.5 py-2.5 text-xs text-[#8C6330]">
            <span aria-hidden="true" className="mt-1 h-1.5 w-1.5 shrink-0 rounded-[1px] bg-[#C4965A]" />
            <span>{active.privacyNote}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

interface FaqItem {
  q: string;
  a: string;
}

const FAQ_ITEMS: readonly FaqItem[] = [
  {
    q: "Do individual farmers or miners need TraceAfrica accounts or crypto wallets?",
    a: "No. Organizations (cooperatives, washing stations, exporters) are the operational users. An organization can register source lots and optionally attach farmer- or supplier-level declarations and receipts without requiring farmers to own smartphones or Solana wallets.",
  },
  {
    q: "What does on-chain cryptographic verification prove—and what doesn't it prove?",
    a: "When TraceAfrica recomputes a batch's canonical SHA-256 hash and matches it to the Solana Devnet account, it proves the published data has not been altered since registration and was signed by the organization's bound authority wallet. It does not independently certify physical origin or organic status without supporting third-party evidence.",
  },
  {
    q: "How do commercial sales handle both SOL payments and bank wire transfers?",
    a: "Commercial sales lock fixed terms on Solana and reserve the batch. Buyers can pay atomically in Devnet SOL via the Anchor program, or submit bank transfer evidence alongside a verification fee so a platform administrator can audit and sign an on-chain bank attestation before custody transfers.",
  },
  {
    q: "Are private business invoices, receipts, and farmer details published to Solana?",
    a: "Never. Private files live in Row-Level-Security protected Supabase buckets accessible only to authorized organization members (and platform reviewers where applicable). Only compact identifiers, quantities, statuses, and SHA-256 commitments are written to Solana.",
  },
  {
    q: "What happens if an organization discovers a typo after a batch is published on-chain?",
    a: "Published lots cannot be deleted or silently overwritten. Organizations append versioned corrections with an explicit reason, preserving the original immutable commitment while automatically flagging any downstream derived batches for review.",
  },
];

export function FaqAccordion() {
  const [openIndex, setOpenIndex] = React.useState<number | null>(0);

  return (
    <div className="divide-y divide-[#DDD5C3] border-t border-[#DDD5C3]">
      {FAQ_ITEMS.map((item, idx) => {
        const isOpen = openIndex === idx;
        return (
          <div key={item.q} className="bg-[#FCFBF7]">
            <button
              type="button"
              aria-expanded={isOpen}
              onClick={() => setOpenIndex(isOpen ? null : idx)}
              className="flex w-full items-center justify-between gap-4 px-6 py-5 text-left transition-colors hover:bg-[#F7F3E9]/70 sm:px-8"
            >
              <span className="text-base font-medium tracking-[-0.015em] text-[#202725]">
                {item.q}
              </span>
              <span
                aria-hidden="true"
                className={cn(
                  "flex h-7 w-7 shrink-0 items-center justify-center rounded-sm border border-[#DDD5C3] bg-[#F7F3E9] font-mono text-sm text-[#143D32] transition-transform duration-200",
                  isOpen && "rotate-45 bg-[#143D32] text-[#F7F3E9]",
                )}
              >
                +
              </span>
            </button>
            {isOpen ? (
              <div className="border-t border-[#EAE4D5] bg-[#F7F3E9]/45 px-6 py-4 text-sm leading-relaxed text-[#4F5A56] sm:px-8">
                {item.a}
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
