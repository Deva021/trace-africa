import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { countryName } from "@/features/organizations/countries";
import { explorerUrl } from "@/lib/solana/config";
import type { PassportNode } from "../server/passport";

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
    <div className={level === 0 ? "" : "border-l-2 border-[#cfe3da] pl-4"}>
      <div className="rounded-xl border border-[#dce4e0] bg-white p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#546869]">
              {node.batchKind === "transformed" ? "Transformation output" : "Source lot"} · {node.commodityCode}
            </p>
            <h3 className="break-words text-lg font-semibold text-[#102325]">
              {level > 0 ? (
                <Link href={`/p/${node.id}`} className="hover:underline">
                  {node.name}
                </Link>
              ) : (
                node.name
              )}
            </h3>
            <p className="font-mono text-xs text-[#546869]">{node.reference}</p>
          </div>
          <VerdictBadge verdict={node.verdict} />
        </div>
        <dl className="mt-3 grid grid-cols-1 gap-x-4 gap-y-1 text-sm sm:grid-cols-[10rem_1fr]">
          <dt className="text-[#546869]">Quantity</dt>
          <dd className="font-mono">
            {node.quantityText} {node.quantityUnit}
          </dd>
          <dt className="text-[#546869]">Declared origin</dt>
          <dd>{[countryName(node.originCountry), node.originRegion].filter(Boolean).join(" · ")}</dd>
          {node.productionStart || node.productionEnd ? (
            <>
              <dt className="text-[#546869]">Production period</dt>
              <dd>
                {node.productionStart ?? "?"} – {node.productionEnd ?? "?"}
              </dd>
            </>
          ) : null}
          <dt className="text-[#546869]">Registered by</dt>
          <dd>{node.organizationName}</dd>
          <dt className="text-[#546869]">Current custodian</dt>
          <dd>{node.custodianName}</dd>
          <dt className="text-[#546869]">Status (on chain)</dt>
          <dd>{(node.onchainStatus ?? node.lifecycleStatus).replace("_", " ")}</dd>
          {node.sources.length > 0 ? (
            <>
              <dt className="text-[#546869]">Declared sources</dt>
              <dd>
                {node.sources.map((s, i) => (
                  <span key={i} className="block">
                    {s.name}{" "}
                    <span className="text-[#546869]">
                      ({s.type.replace(/_/g, " ")}
                      {s.country ? `, ${countryName(s.country)}` : ""}
                      {s.region ? `, ${s.region}` : ""})
                    </span>
                  </span>
                ))}
              </dd>
            </>
          ) : null}
          <dt className="text-[#546869]">Private evidence</dt>
          <dd>{node.evidenceCount} file(s) held privately by the organization (hash-committed, not public)</dd>
          {node.correctionsCount > 0 ? (
            <>
              <dt className="text-[#546869]">Corrections</dt>
              <dd>{node.correctionsCount} append-only correction(s); the original commitment is preserved</dd>
            </>
          ) : null}
          {node.reviewFlags.length > 0 ? (
            <>
              <dt className="text-[#9a3b2e]">Review flags</dt>
              <dd className="text-[#9a3b2e]">{node.reviewFlags.join("; ")}</dd>
            </>
          ) : null}
          {node.custodyHistory.length > 0 ? (
            <>
              <dt className="text-[#546869]">Custody history</dt>
              <dd>
                {node.custodyHistory.map((c, i) => (
                  <span key={i} className="block">
                    {c.from} → {c.to}
                    {c.sale ? " (paid sale)" : ""}
                    {c.tx ? (
                      <>
                        {" "}
                        ·{" "}
                        <a className="font-mono text-xs text-[#0d6e52] underline" href={explorerUrl("tx", c.tx)} target="_blank" rel="noreferrer">
                          tx ↗
                        </a>
                      </>
                    ) : null}
                  </span>
                ))}
              </dd>
            </>
          ) : null}
          <dt className="text-[#546869]">Recomputed SHA-256</dt>
          <dd className="break-all font-mono text-xs">{node.recordHashHex}</dd>
          {node.chainPda ? (
            <>
              <dt className="text-[#546869]">Solana account</dt>
              <dd className="break-all font-mono text-xs">
                <a className="text-[#0d6e52] underline" href={explorerUrl("address", node.chainPda)} target="_blank" rel="noreferrer">
                  {node.chainPda} ↗
                </a>
                {node.chainTx ? (
                  <>
                    {" "}
                    ·{" "}
                    <a className="text-[#0d6e52] underline" href={explorerUrl("tx", node.chainTx)} target="_blank" rel="noreferrer">
                      registration tx ↗
                    </a>
                  </>
                ) : null}
              </dd>
            </>
          ) : null}
        </dl>
      </div>
      {node.parents.length > 0 ? (
        <div className="mt-3 space-y-3 pl-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#546869]">Made from {node.parents.length} input lots</p>
          {node.parents.map((p) => (
            <PassportNodeCard key={p.id} node={p} level={level + 1} />
          ))}
        </div>
      ) : null}
    </div>
  );
}
