import { scaleQuantityToU64 } from "@/features/batches/canonical-hash";
import { commitmentVerdict, type CommitmentVerdict } from "@/features/passports/verify";

export type AuditSeverity = "info" | "warning" | "critical";
export type AuditVerdict = "pass" | "warn" | "fail";

export interface AuditFinding {
  code:
    | "COMMITMENT_VERIFIED"
    | "COMMITMENT_MISMATCH"
    | "CHAIN_UNAVAILABLE"
    | "NOT_ON_CHAIN"
    | "MISSING_SOURCE_DECLARATION"
    | "MISSING_EVIDENCE_DOCUMENT"
    | "PRODUCTION_PERIOD_INVALID"
    | "LINEAGE_MASS_BALANCE_EXCEEDED"
    | "LINEAGE_COMMODITY_MISMATCH"
    | "LINEAGE_UNIT_MISMATCH"
    | "UPSTREAM_REVIEW_FLAGS"
    | "POST_PUBLICATION_CORRECTIONS";
  severity: AuditSeverity;
  title: string;
  detail: string;
  citations: string[];
}

export interface AuditBatchSnapshot {
  id: string;
  reference: string;
  name: string;
  batchKind: string;
  commodityCode: string;
  originCountryCode: string;
  quantityText: string;
  quantityUnit: string;
  productionPeriodStart: string | null;
  productionPeriodEnd: string | null;
  lifecycleStatus: string;
  storedHashHex: string | null;
  recomputedHashHex: string;
  sourcesCount: number;
  evidenceCount: number;
  correctionsCount: number;
  reviewFlags: string[];
  parents?: [AuditParentSnapshot, AuditParentSnapshot] | null;
  onchain?: {
    recordHashHex: string;
    quantityScaled: bigint;
    unit: string;
    parentBatchIds: [string, string] | null;
  } | null;
}

export interface AuditParentSnapshot {
  id: string;
  reference: string;
  name: string;
  commodityCode: string;
  quantityText: string;
  quantityUnit: string;
  lifecycleStatus: string;
}

export interface SupplyChainAuditEvaluation {
  verdict: AuditVerdict;
  score: number;
  summary: string;
  onchainVerified: boolean;
  chainVerdict: CommitmentVerdict;
  findings: AuditFinding[];
}

/**
 * Pure, deterministic, read-only supply-chain audit evaluator (T3.6).
 * Cross-checks canonical SHA-256 commitments, Solana Devnet state, mass-balance
 * across 2-to-1 transformations, commodity/unit consistency, declared sources,
 * supporting evidence, and upstream review flags.
 */
export function evaluateSupplyChainAudit(snapshot: AuditBatchSnapshot): SupplyChainAuditEvaluation {
  const findings: AuditFinding[] = [];
  const quantityScaled = scaleQuantityToU64(snapshot.quantityText);
  const parentIds: [string, string] | null = snapshot.parents
    ? [snapshot.parents[0].id, snapshot.parents[1].id]
    : null;

  const chainVerdict = commitmentVerdict({
    recomputedHashHex: snapshot.recomputedHashHex,
    storedHashHex: snapshot.storedHashHex,
    quantityScaled,
    unit: snapshot.quantityUnit,
    parentBatchIds: parentIds,
    onchain: snapshot.onchain,
  });

  if (chainVerdict === "verified") {
    findings.push({
      code: "COMMITMENT_VERIFIED",
      severity: "info",
      title: "Canonical SHA-256 commitment verified on Solana",
      detail: `Recomputed SHA-256 (${snapshot.recomputedHashHex.slice(0, 12)}…) matches both the database commitment and the live Solana BatchAccount.`,
      citations: [`batch:${snapshot.reference}`, `sha256:${snapshot.recomputedHashHex}`],
    });
  } else if (chainVerdict === "mismatch") {
    findings.push({
      code: "COMMITMENT_MISMATCH",
      severity: "critical",
      title: "Cryptographic commitment mismatch detected",
      detail:
        "The recomputed canonical SHA-256 hash, quantity, unit, or parent lineage does not match the stored database hash or the Solana BatchAccount.",
      citations: [
        `batch:${snapshot.reference}`,
        `recomputed:${snapshot.recomputedHashHex}`,
        `stored:${snapshot.storedHashHex ?? "none"}`,
      ],
    });
  } else if (chainVerdict === "not_on_chain") {
    findings.push({
      code: "NOT_ON_CHAIN",
      severity: "warning",
      title: "Lot is not yet registered on Solana Devnet",
      detail: "No confirmed BatchAccount was found on Solana Devnet for this lot.",
      citations: [`batch:${snapshot.reference}`],
    });
  } else {
    findings.push({
      code: "CHAIN_UNAVAILABLE",
      severity: "info",
      title: "Solana Devnet RPC was unreachable during check",
      detail: "Off-chain canonical hash was verified against the stored commitment; re-run audit when RPC is reachable.",
      citations: [`batch:${snapshot.reference}`],
    });
  }

  // Production date window check
  if (
    snapshot.productionPeriodStart &&
    snapshot.productionPeriodEnd &&
    snapshot.productionPeriodStart > snapshot.productionPeriodEnd
  ) {
    findings.push({
      code: "PRODUCTION_PERIOD_INVALID",
      severity: "critical",
      title: "Production period start date is after end date",
      detail: `Declared production start (${snapshot.productionPeriodStart}) is later than end (${snapshot.productionPeriodEnd}).`,
      citations: [`batch:${snapshot.reference}`],
    });
  }

  // Source lots: check declared sources and evidence
  if (snapshot.batchKind === "source") {
    if (snapshot.sourcesCount === 0) {
      findings.push({
        code: "MISSING_SOURCE_DECLARATION",
        severity: "warning",
        title: "No origin source declaration attached",
        detail: "Source lots should name at least one farm, cooperative, mine site, or aggregation point.",
        citations: [`batch:${snapshot.reference}`],
      });
    }
    if (snapshot.evidenceCount === 0) {
      findings.push({
        code: "MISSING_EVIDENCE_DOCUMENT",
        severity: "warning",
        title: "No supporting evidence files uploaded",
        detail: "No private evidence documents (certificates, assay reports, receipts) are attached to support this source lot.",
        citations: [`batch:${snapshot.reference}`],
      });
    }
  }

  // Transformation lots: check 2-to-1 lineage mass balance, commodity, and unit consistency
  if (snapshot.batchKind === "transformed" && snapshot.parents) {
    const [pA, pB] = snapshot.parents;
    const parentCitations = [`batch:${snapshot.reference}`, `parent:${pA.reference}`, `parent:${pB.reference}`];

    if (pA.commodityCode !== snapshot.commodityCode || pB.commodityCode !== snapshot.commodityCode) {
      findings.push({
        code: "LINEAGE_COMMODITY_MISMATCH",
        severity: "critical",
        title: "Output commodity differs from parent lots",
        detail: `Output lot commodity (${snapshot.commodityCode}) does not match parents (${pA.commodityCode}, ${pB.commodityCode}).`,
        citations: parentCitations,
      });
    }

    if (pA.quantityUnit !== snapshot.quantityUnit || pB.quantityUnit !== snapshot.quantityUnit) {
      findings.push({
        code: "LINEAGE_UNIT_MISMATCH",
        severity: "warning",
        title: "Mixed quantity units across transformation inputs and output",
        detail: `Output uses '${snapshot.quantityUnit}' while parents use '${pA.quantityUnit}' and '${pB.quantityUnit}'. Verify unit conversion manually.`,
        citations: parentCitations,
      });
    } else {
      const sumParents = scaleQuantityToU64(pA.quantityText) + scaleQuantityToU64(pB.quantityText);
      if (quantityScaled > sumParents) {
        findings.push({
          code: "LINEAGE_MASS_BALANCE_EXCEEDED",
          severity: "critical",
          title: "Output quantity exceeds combined input quantities (mass-balance violation)",
          detail: `Transformation output (${snapshot.quantityText} ${snapshot.quantityUnit}) is greater than the sum of inputs ${pA.reference} (${pA.quantityText} ${pA.quantityUnit}) + ${pB.reference} (${pB.quantityText} ${pB.quantityUnit}).`,
          citations: parentCitations,
        });
      }
    }
  }

  // Upstream review flags from append-only corrections
  if (snapshot.reviewFlags.length > 0) {
    findings.push({
      code: "UPSTREAM_REVIEW_FLAGS",
      severity: "warning",
      title: `${snapshot.reviewFlags.length} upstream correction review flag(s) active`,
      detail: snapshot.reviewFlags.join(" · "),
      citations: [`batch:${snapshot.reference}`],
    });
  }

  if (snapshot.correctionsCount > 0) {
    findings.push({
      code: "POST_PUBLICATION_CORRECTIONS",
      severity: "info",
      title: `${snapshot.correctionsCount} append-only metadata correction(s) recorded`,
      detail: "Original on-chain quantities and commitment hash remain intact; off-chain metadata corrections are logged.",
      citations: [`batch:${snapshot.reference}`],
    });
  }

  const criticalCount = findings.filter((f) => f.severity === "critical").length;
  const warningCount = findings.filter((f) => f.severity === "warning").length;

  const verdict: AuditVerdict = criticalCount > 0 ? "fail" : warningCount > 0 ? "warn" : "pass";
  const rawScore = 100 - criticalCount * 45 - warningCount * 15;
  const score = Math.max(0, Math.min(100, rawScore));

  const summary =
    verdict === "pass"
      ? `Lot ${snapshot.reference} passed all cryptographic, mass-balance, and provenance checks (${score}/100).`
      : verdict === "warn"
        ? `Lot ${snapshot.reference} passed cryptographic integrity with ${warningCount} provenance advisory notice(s) (${score}/100).`
        : `Lot ${snapshot.reference} failed supply-chain audit with ${criticalCount} critical integrity/lineage violation(s) (${score}/100).`;

  return {
    verdict,
    score,
    summary,
    onchainVerified: chainVerdict === "verified",
    chainVerdict,
    findings,
  };
}
