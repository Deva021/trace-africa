import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { countryName } from "@/features/organizations/countries";
import { explorerUrl } from "@/lib/solana/config";
import type { PassportNode } from "../server/passport";
import { formatQuantity } from "@/features/commodities/schemas";

const VERDICT = {
  verified: { variant: "confirmed", text: "Record hash verified on Solana" },
  mismatch: { variant: "danger", text: "MISMATCH: published data does not match the on-chain commitment" },
  not_on_chain: { variant: "danger", text: "No on-chain commitment found" },
  unavailable: { variant: "pending", text: "Solana unreachable; verification not performed" },
} as const;

export function VerdictBadge({ verdict }: { verdict: PassportNode["verdict"] }) {
  const v = VERDICT[verdict];
  return (
    <Badge variant={v.variant} dot>
      {v.text}
    </Badge>
  );
}

/** One lot in the provenance tree. Parent origins render recursively (two-input ancestry). */
export function PassportNodeCard({ node, level = 0 }: { node: PassportNode; level?: number }) {
  return (
    <div className={level === 0 ? "" : "mt-4 border-l-2 border-[#C4965A] pl-4 sm:pl-5"}>
      <div className="overflow-hidden rounded-xl border border-[#DDD5C3] bg-[#FCFBF7]">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#EAE4D5] bg-[#F7F3E9]/70 px-5 py-4">
          <div className="min-w-0">
            <p className="font-mono text-[11px] font-medium uppercase tracking-[0.09em] text-[#4F5A56]">
              {node.batchKind === "transformed" ? "Transformation Output" : "Source Lot"} ·{" "}
              {node.commodityCode}
            </p>
            <h3 className="mt-1 break-words text-lg font-semibold tracking-[-0.02em] text-[#202725]">
              {level > 0 ? (
                <Link href={`/p/${node.id}`} className="text-[#143D32] underline-offset-4 hover:underline">
                  {node.name}
                </Link>
              ) : (
                node.name
              )}
            </h3>
            <p className="mt-0.5 font-mono text-xs text-[#4F5A56]">{node.reference}</p>
          </div>
          <VerdictBadge verdict={node.verdict} />
        </div>

        <div className="p-5">
          <dl className="grid grid-cols-1 gap-x-6 gap-y-3 text-sm sm:grid-cols-[11rem_1fr]">
            <dt className="font-medium text-[#4F5A56]">Quantity</dt>
            <dd className="font-mono font-medium text-[#202725]">
              {formatQuantity(node.quantityText)} {node.quantityUnit}
            </dd>

            <dt className="font-medium text-[#4F5A56]">Declared origin</dt>
            <dd className="text-[#202725]">
              {[countryName(node.originCountry), node.originRegion].filter(Boolean).join(" · ") || "—"}
            </dd>

            {node.productionStart || node.productionEnd ? (
              <>
                <dt className="font-medium text-[#4F5A56]">Production period</dt>
                <dd className="text-[#202725]">
                  {node.productionStart ?? "?"} – {node.productionEnd ?? "?"}
                </dd>
              </>
            ) : null}

            <dt className="font-medium text-[#4F5A56]">Registered by</dt>
            <dd className="text-[#202725]">{node.organizationName}</dd>

            <dt className="font-medium text-[#4F5A56]">Current custodian</dt>
            <dd className="font-medium text-[#143D32]">{node.custodianName}</dd>

            <dt className="font-medium text-[#4F5A56]">Status (on chain)</dt>
            <dd className="font-mono text-xs uppercase text-[#202725]">
              {(node.onchainStatus ?? node.lifecycleStatus).replace("_", " ")}
            </dd>

            {node.sources.length > 0 ? (
              <>
                <dt className="font-medium text-[#4F5A56]">Declared sources</dt>
                <dd className="space-y-1 text-[#202725]">
                  {node.sources.map((s, i) => (
                    <span key={i} className="block">
                      {s.name}{" "}
                      <span className="text-[#4F5A56]">
                        ({s.type.replace(/_/g, " ")}
                        {s.country ? `, ${countryName(s.country)}` : ""}
                        {s.region ? `, ${s.region}` : ""})
                      </span>
                    </span>
                  ))}
                </dd>
              </>
            ) : null}

            <dt className="font-medium text-[#4F5A56]">Private evidence</dt>
            <dd className="text-[#4F5A56]">
              {node.evidenceCount} file(s) held privately by the organization (hash-committed, not public)
            </dd>

            {node.correctionsCount > 0 ? (
              <>
                <dt className="font-medium text-[#4F5A56]">Corrections</dt>
                <dd className="text-[#202725]">
                  {node.correctionsCount} append-only correction(s); the original commitment is preserved
                </dd>
              </>
            ) : null}

            {node.reviewFlags.length > 0 ? (
              <>
                <dt className="font-medium text-[#B91C1C]">Review flags</dt>
                <dd className="font-medium text-[#B91C1C]">{node.reviewFlags.join("; ")}</dd>
              </>
            ) : null}

            {node.custodyHistory.length > 0 ? (
              <>
                <dt className="font-medium text-[#4F5A56]">Custody history</dt>
                <dd className="space-y-1.5">
                  {node.custodyHistory.map((c, i) => (
                    <div
                      key={i}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#EAE4D5] bg-white px-3 py-1.5 text-xs"
                    >
                      <span className="font-medium text-[#202725]">
                        {c.from} → {c.to}
                        {c.sale ? " (paid sale)" : ""}
                      </span>
                      {c.tx ? (
                        <a
                          className="font-mono text-[#143D32] underline underline-offset-2"
                          href={explorerUrl("tx", c.tx)}
                          target="_blank"
                          rel="noreferrer"
                        >
                          tx ↗
                        </a>
                      ) : null}
                    </div>
                  ))}
                </dd>
              </>
            ) : null}
          </dl>

          {/* Cryptographic Proof Details */}
          <div className="mt-5 rounded-lg border border-[#EAE4D5] bg-[#F7F3E9]/60 p-3.5 text-xs">
            <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-[#4F5A56]">
              Cryptographic Integrity Proof
            </p>
            <div className="mt-2 space-y-1.5 font-mono">
              <div className="flex flex-col gap-0.5 sm:flex-row sm:gap-3">
                <span className="shrink-0 text-[#4F5A56]">SHA-256:</span>
                <span className="break-all text-[#202725]">{node.recordHashHex}</span>
              </div>
              {node.chainPda ? (
                <div className="flex flex-col gap-0.5 sm:flex-row sm:gap-3">
                  <span className="shrink-0 text-[#4F5A56]">Solana PDA:</span>
                  <span className="flex flex-wrap items-center gap-2 break-all">
                    <a
                      className="text-[#143D32] underline underline-offset-2"
                      href={explorerUrl("address", node.chainPda)}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {node.chainPda} ↗
                    </a>
                    {node.chainTx ? (
                      <a
                        className="text-[#8C6330] underline underline-offset-2"
                        href={explorerUrl("tx", node.chainTx)}
                        target="_blank"
                        rel="noreferrer"
                      >
                        registration tx ↗
                      </a>
                    ) : null}
                  </span>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </div>

      {node.parents.length > 0 ? (
        <div className="mt-4 space-y-4">
          <p className="font-mono text-[11px] font-medium uppercase tracking-[0.09em] text-[#8C6330]">
            Input Source Lots ({node.parents.length})
          </p>
          {node.parents.map((p) => (
            <PassportNodeCard key={p.id} node={p} level={level + 1} />
          ))}
        </div>
      ) : null}
    </div>
  );
}
