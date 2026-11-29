/**
 * Deterministic canonical record serialization and SHA-256 commitment hashing
 * for TraceAfrica batches (T2.2).
 *
 * Pure isomorphic module (uses standard Web Crypto `crypto.subtle.digest` and
 * string decimal math with zero floating-point operations), safe for Node tests,
 * Next.js Server Actions/Routes, and Client verification checks.
 */

export const CANONICAL_BATCH_SCHEMA = "traceafrica.batch.v1" as const;

const DECIMAL_RE = /^(\d{1,9})(?:\.(\d{1,6}))?$/;
const SCALE_DECIMALS = 6;
const MICRO_SCALE = BigInt(1_000_000);

export interface CanonicalDeclaredSourceInput {
  id: string;
  source_type: string;
  name: string;
  country_code: string | null;
  region: string | null;
  locality: string | null;
  external_reference: string | null;
  notes: string | null;
  created_at?: string;
}

export interface CanonicalEvidenceInput {
  id: string;
  document_type: string;
  mime_type: string;
  size_bytes: number;
  content_sha256: string;
  source_declaration_id: string | null;
  created_at?: string;
}

export interface CanonicalBatchRecordInput {
  id: string;
  organization_id: string;
  batch_kind: string;
  commodity_code: string;
  reference: string;
  name: string;
  origin_country_code: string;
  origin_region: string | null;
  origin_locality: string | null;
  quantity_text: string;
  quantity_unit: string;
  production_period_start: string | null;
  production_period_end: string | null;
  details_schema_version: number;
  details: unknown;
  notes: string | null;
  sources: readonly CanonicalDeclaredSourceInput[];
  evidence: readonly CanonicalEvidenceInput[];
  /**
   * Transformation outputs only (T2.3): the two parent lot ids in on-chain order
   * (parent_a, parent_b). Omitted for source lots so their commitments are unchanged.
   */
  parent_batch_ids?: readonly [string, string] | null;
}

export interface CanonicalBatchCommitment {
  canonicalJson: string;
  quantityScaled: bigint;
  unitBytes: Uint8Array;
  digestBytes: Uint8Array;
  digestHex: string;
}

/**
 * Converts an exact decimal quantity string (`1..9` integer digits, `0..6`
 * fractional digits) into micro-units (`quantity * 10^6`) without floating point.
 */
export function scaleQuantityToU64(quantityText: string): bigint {
  const trimmed = quantityText.trim();
  const match = DECIMAL_RE.exec(trimmed);
  if (!match) {
    throw new Error(`Invalid decimal quantity for on-chain scaling: "${quantityText}"`);
  }
  const whole = BigInt(match[1]);
  const fracPadded = (match[2] ?? "").padEnd(SCALE_DECIMALS, "0");
  const frac = BigInt(fracPadded);
  const scaled = whole * MICRO_SCALE + frac;
  if (scaled <= BigInt(0)) {
    throw new Error("Quantity must be greater than zero.");
  }
  return scaled;
}

/** Formats an ASCII quantity unit (`kg`, `g`, `t`, `lb`, `ct`) into a fixed 8-byte array. */
export function encodeUnitBytes(unit: string): Uint8Array {
  const trimmed = unit.trim();
  if (trimmed.length === 0 || trimmed.length > 8) {
    throw new Error(`Invalid unit "${unit}" (expected 1..8 ASCII bytes)`);
  }
  const encoded = new TextEncoder().encode(trimmed);
  if (encoded.length > 8) {
    throw new Error(`Unit "${unit}" exceeds 8 bytes`);
  }
  const out = new Uint8Array(8);
  out.set(encoded, 0);
  return out;
}

/** Normalizes Postgres bytea (`\x...` hex) or raw hex into lowercase 64-char SHA-256 hex. */
export function normalizeSha256Hex(raw: string): string {
  const cleaned = raw.trim().replace(/^\\x/i, "").replace(/^0x/i, "").toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(cleaned)) {
    throw new Error(`Expected 64-char SHA-256 hex string, got "${raw}"`);
  }
  return cleaned;
}

export function hexToBytes32(hex: string): Uint8Array {
  const normalized = normalizeSha256Hex(hex);
  return Uint8Array.from({ length: 32 }, (_, i) => parseInt(normalized.slice(i * 2, i * 2 + 2), 16));
}

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Recursively sorts object keys lexicographically so JSONB fields produce an
 * identical byte sequence regardless of PostgreSQL key storage order.
 */
export function canonicalizeJsonValue(value: unknown): unknown {
  if (value === null || typeof value !== "object") {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => canonicalizeJsonValue(item));
  }
  const record = value as Record<string, unknown>;
  const sorted: Record<string, unknown> = {};
  for (const key of Object.keys(record).sort()) {
    const child = record[key];
    if (child !== undefined) {
      sorted[key] = canonicalizeJsonValue(child);
    }
  }
  return sorted;
}

function compareByOrder(
  a: { created_at?: string; id: string },
  b: { created_at?: string; id: string },
): number {
  const timeA = a.created_at ?? "";
  const timeB = b.created_at ?? "";
  if (timeA < timeB) return -1;
  if (timeA > timeB) return 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** Builds the deterministic canonical JSON string for a batch record. */
export function buildCanonicalBatchPayload(input: CanonicalBatchRecordInput): {
  canonicalJson: string;
  quantityScaled: bigint;
  unitBytes: Uint8Array;
} {
  const quantityScaled = scaleQuantityToU64(input.quantity_text);
  const unitBytes = encodeUnitBytes(input.quantity_unit);

  const orderedSources = [...input.sources].sort(compareByOrder).map((source) => ({
    id: source.id.toLowerCase(),
    source_type: source.source_type,
    name: source.name,
    country_code: source.country_code ?? null,
    region: source.region ?? null,
    locality: source.locality ?? null,
    external_reference: source.external_reference ?? null,
    notes: source.notes ?? null,
  }));

  const orderedEvidence = [...input.evidence].sort(compareByOrder).map((doc) => ({
    id: doc.id.toLowerCase(),
    document_type: doc.document_type,
    mime_type: doc.mime_type,
    size_bytes: doc.size_bytes,
    content_sha256: normalizeSha256Hex(doc.content_sha256),
    source_declaration_id: doc.source_declaration_id ? doc.source_declaration_id.toLowerCase() : null,
  }));

  const payload = canonicalizeJsonValue({
    schema: CANONICAL_BATCH_SCHEMA,
    batch_id: input.id.toLowerCase(),
    organization_id: input.organization_id.toLowerCase(),
    batch_kind: input.batch_kind,
    commodity_code: input.commodity_code,
    reference: input.reference,
    name: input.name,
    origin_country_code: input.origin_country_code.toUpperCase(),
    origin_region: input.origin_region ?? null,
    origin_locality: input.origin_locality ?? null,
    quantity_scaled: quantityScaled.toString(),
    quantity_unit: input.quantity_unit,
    production_period_start: input.production_period_start ?? null,
    production_period_end: input.production_period_end ?? null,
    details_schema_version: input.details_schema_version,
    details: input.details,
    notes: input.notes ?? null,
    declared_sources: orderedSources,
    evidence_documents: orderedEvidence,
    ...(input.parent_batch_ids
      ? { parent_batch_ids: input.parent_batch_ids.map((id) => id.toLowerCase()) }
      : {}),
  });

  return {
    canonicalJson: JSON.stringify(payload),
    quantityScaled,
    unitBytes,
  };
}

/** Computes the SHA-256 commitment for the canonical batch record. */
export async function computeCanonicalBatchCommitment(
  input: CanonicalBatchRecordInput,
): Promise<CanonicalBatchCommitment> {
  const { canonicalJson, quantityScaled, unitBytes } = buildCanonicalBatchPayload(input);
  const encoded = new TextEncoder().encode(canonicalJson);
  const digestBuffer = await globalThis.crypto.subtle.digest("SHA-256", encoded);
  const digestBytes = new Uint8Array(digestBuffer);
  return {
    canonicalJson,
    quantityScaled,
    unitBytes,
    digestBytes,
    digestHex: bytesToHex(digestBytes),
  };
}
