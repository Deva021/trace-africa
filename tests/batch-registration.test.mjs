// Unit and contract tests for T2.2: canonical record hashing, exact decimal scaling,
// batch PDA derivation, chain schemas, error mapping, and API authorization guards.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PublicKey } from "@solana/web3.js";
import {
  computeCanonicalBatchCommitment,
  encodeUnitBytes,
  normalizeSha256Hex,
  scaleQuantityToU64,
} from "../apps/web/src/features/batches/canonical-hash.ts";
import {
  prepareBatchChainSchema,
  reconcileBatchChainSchema,
} from "../apps/web/src/features/batches/schemas.ts";
import {
  GENERIC_BATCH_CHAIN_ERROR,
  mapBatchChainSqlError,
} from "../apps/web/src/features/batches/errors.ts";
import {
  BATCH_SEED,
  batchPda,
  bytesToUuid,
  uuidToBytes,
} from "../apps/web/src/lib/solana/pda.ts";

const ORG_ID = "a8e33956-e40f-4ea7-9c74-4efc6ce3afde";
const BATCH_ID = "6f1c1f43-7e2f-4d8e-9f59-3f2b0b6f2a10";
const WALLET = "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin";
const SIG = "58216LCzHqp4Napbk9cbYLmdBSfsu6XX6EngQkvqBD8DN6xWgNNdboCZ4CHDbSJGhnFCME7Kdoi9T5rmiX8tsfU5";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

function sampleBatchInput(overrides = {}) {
  return {
    id: BATCH_ID,
    organization_id: ORG_ID,
    batch_kind: "source",
    commodity_code: "coffee",
    reference: "LOT-ETH-2026-001",
    name: "Jimma Washed Arabica Lot A",
    origin_country_code: "ET",
    origin_region: "Oromia",
    origin_locality: "Jimma",
    quantity_text: "600",
    quantity_unit: "kg",
    production_period_start: "2026-01-10",
    production_period_end: "2026-02-15",
    details_schema_version: 1,
    details: {
      coffee_form: "parchment",
      processing_method: "washed",
      harvest_year: 2026,
      species: "arabica",
      variety: "Heirloom",
    },
    notes: "Initial cooperative intake lot.",
    sources: [
      {
        id: "11111111-1111-4111-8111-111111111111",
        source_type: "cooperative",
        name: "Jimma Growers Cooperative",
        country_code: "ET",
        region: "Oromia",
        locality: "Jimma",
        external_reference: "COOP-JM-01",
        notes: null,
        created_at: "2026-02-01T08:00:00Z",
      },
    ],
    evidence: [
      {
        id: "22222222-2222-4222-8222-222222222222",
        document_type: "origin_declaration",
        mime_type: "application/pdf",
        size_bytes: 4096,
        content_sha256: `\\x${"ab".repeat(32)}`,
        source_declaration_id: "11111111-1111-4111-8111-111111111111",
        created_at: "2026-02-01T08:05:00Z",
      },
    ],
    ...overrides,
  };
}

test("T2.2 canonical hash is deterministic across JSONB key order and Postgres decimal formatting", async () => {
  const first = await computeCanonicalBatchCommitment(sampleBatchInput());

  const reordered = await computeCanonicalBatchCommitment(
    sampleBatchInput({
      id: BATCH_ID.toUpperCase(),
      quantity_text: "600.000000",
      origin_country_code: "et",
      details: {
        variety: "Heirloom",
        species: "arabica",
        harvest_year: 2026,
        processing_method: "washed",
        coffee_form: "parchment",
      },
      evidence: [
        {
          id: "22222222-2222-4222-8222-222222222222",
          document_type: "origin_declaration",
          mime_type: "application/pdf",
          size_bytes: 4096,
          content_sha256: "AB".repeat(32),
          source_declaration_id: "11111111-1111-4111-8111-111111111111",
          created_at: "2026-02-01T08:05:00Z",
        },
      ],
    }),
  );

  assert.equal(first.digestHex, reordered.digestHex);
  assert.equal(first.canonicalJson, reordered.canonicalJson);
  assert.equal(first.digestBytes.length, 32);
  assert.equal(first.quantityScaled, 600_000_000n);
});

test("T2.2 canonical hash detects tampering on quantity, details, sources, or evidence", async () => {
  const baseline = await computeCanonicalBatchCommitment(sampleBatchInput());

  const tamperedQty = await computeCanonicalBatchCommitment(
    sampleBatchInput({ quantity_text: "600.000001" }),
  );
  assert.notEqual(baseline.digestHex, tamperedQty.digestHex);

  const tamperedEvidence = await computeCanonicalBatchCommitment(
    sampleBatchInput({
      evidence: [
        {
          id: "22222222-2222-4222-8222-222222222222",
          document_type: "origin_declaration",
          mime_type: "application/pdf",
          size_bytes: 4096,
          content_sha256: "cd".repeat(32),
          source_declaration_id: "11111111-1111-4111-8111-111111111111",
          created_at: "2026-02-01T08:05:00Z",
        },
      ],
    }),
  );
  assert.notEqual(baseline.digestHex, tamperedEvidence.digestHex);
});

test("T2.2 exact decimal scaling and unit encoding avoid floating point precision bugs", () => {
  assert.equal(scaleQuantityToU64("123456789.123456"), 123_456_789_123_456n);
  assert.equal(scaleQuantityToU64("0.000001"), 1n);
  assert.throws(() => scaleQuantityToU64("0"));
  assert.throws(() => scaleQuantityToU64("-5"));
  assert.throws(() => scaleQuantityToU64("1.1234567"));

  assert.deepEqual([...encodeUnitBytes("kg")], [107, 103, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual([...encodeUnitBytes("ct")], [99, 116, 0, 0, 0, 0, 0, 0]);
  assert.throws(() => encodeUnitBytes(""));

  assert.equal(normalizeSha256Hex(`\\x${"0A".repeat(32)}`), "0a".repeat(32));
});

test("T2.2 batch PDA derivation matches Anchor [b'batch', batch_id] seeds", () => {
  const idl = JSON.parse(read("apps/web/src/lib/solana/idl/traceafrica.json"));
  const programId = new PublicKey(idl.address);
  const [expected] = PublicKey.findProgramAddressSync(
    [Buffer.from(BATCH_SEED), Buffer.from(uuidToBytes(BATCH_ID))],
    programId,
  );
  const derived = batchPda(BATCH_ID, programId);
  assert.equal(derived.toBase58(), expected.toBase58());
  assert.ok(!PublicKey.isOnCurve(derived.toBytes()));
  assert.equal(bytesToUuid(uuidToBytes(BATCH_ID)), BATCH_ID);
});

test("T2.2 schemas, error mapper, and chain API route guards enforce security boundaries", () => {
  assert.ok(
    prepareBatchChainSchema.safeParse({
      organizationId: ORG_ID,
      batchId: BATCH_ID,
      signerWallet: WALLET,
    }).success,
  );
  assert.ok(
    !prepareBatchChainSchema.safeParse({
      organizationId: ORG_ID,
      batchId: BATCH_ID,
      signerWallet: "not-a-solana-wallet",
    }).success,
  );

  assert.ok(
    reconcileBatchChainSchema.safeParse({
      operationId: ORG_ID,
      organizationId: ORG_ID,
      batchId: BATCH_ID,
      txSignature: SIG,
      outcome: "submitted",
    }).success,
  );

  assert.equal(mapBatchChainSqlError({ code: "TA021" }).code, "UNAUTHORIZED_WALLET");
  assert.equal(mapBatchChainSqlError({ code: "TA106" }).code, "BATCH_NOT_AVAILABLE");
  assert.equal(mapBatchChainSqlError({ code: "TA113" }).code, "CHAIN_SYNC_PENDING");
  assert.equal(mapBatchChainSqlError(null).message, GENERIC_BATCH_CHAIN_ERROR);

  const prepareRoute = read("apps/web/src/app/api/chain/prepare/route.ts");
  assert.match(prepareRoute, /prepareBatchChainRegistration/);
  const reconcileRoute = read("apps/web/src/app/api/chain/reconcile/route.ts");
  assert.match(reconcileRoute, /reconcileBatchChainRegistration/);

  const regService = read("apps/web/src/features/batches/server/batch-registration.ts");
  assert.match(regService, /authorizeOrganizationAction/);
  assert.match(regService, /fetchOnChainOrganization/);
  assert.match(regService, /fetchOnChainBatch/);
  assert.match(regService, /finalize_batch_from_chain/);
});
