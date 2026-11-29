// Unit and contract tests for T2.3 – T3.5: transformation commitments, passport
// verification verdicts (tamper detection), PDA seeds, exact SOL amounts, IDL coverage,
// and static security guards (no private data or service-role code in the browser).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { PublicKey } from "@solana/web3.js";
import { computeCanonicalBatchCommitment } from "../apps/web/src/features/batches/canonical-hash.ts";
import { commitmentVerdict } from "../apps/web/src/features/passports/verify.ts";
import { salePda, transferPda, uuidToBytes } from "../apps/web/src/lib/solana/pda.ts";
import { solToLamports } from "../apps/web/src/features/sales/amounts.ts";
import { evaluateSupplyChainAudit } from "../apps/web/src/features/auditing/evaluator.ts";

const idl = JSON.parse(readFileSync(new URL("../apps/web/src/lib/solana/idl/traceafrica.json", import.meta.url), "utf8"));
const PROGRAM_ID = new PublicKey(idl.address);

const LOT = {
  id: "11111111-1111-4111-8111-111111111111",
  organization_id: "22222222-2222-4222-8222-222222222222",
  batch_kind: "source",
  commodity_code: "coffee",
  reference: "LOT-1",
  name: "Sidama washed",
  origin_country_code: "ET",
  origin_region: "Sidama",
  origin_locality: null,
  quantity_text: "600.000000",
  quantity_unit: "kg",
  production_period_start: null,
  production_period_end: null,
  details_schema_version: 1,
  details: { coffee_form: "green", processing_method: "washed", harvest_year: 2025 },
  notes: null,
  sources: [],
  evidence: [],
};
const PA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const PB = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

test("source lot commitments are unchanged by the T2.3 parent field", async () => {
  const base = await computeCanonicalBatchCommitment(LOT);
  const explicitNull = await computeCanonicalBatchCommitment({ ...LOT, parent_batch_ids: null });
  assert.equal(base.digestHex, explicitNull.digestHex);
  assert.ok(!base.canonicalJson.includes("parent_batch_ids"));
});

test("transformation output commits both parents, in on-chain order", async () => {
  const out = { ...LOT, batch_kind: "transformed" };
  const ab = await computeCanonicalBatchCommitment({ ...out, parent_batch_ids: [PA, PB] });
  const ba = await computeCanonicalBatchCommitment({ ...out, parent_batch_ids: [PB, PA] });
  const none = await computeCanonicalBatchCommitment(out);
  assert.notEqual(ab.digestHex, ba.digestHex);
  assert.notEqual(ab.digestHex, none.digestHex);
  assert.ok(ab.canonicalJson.includes(`"parent_batch_ids":["${PA}","${PB}"]`));
});

test("passport verdict: verified only when DB, stored and on-chain commitments all agree", async () => {
  const c = await computeCanonicalBatchCommitment({ ...LOT, parent_batch_ids: [PA, PB] });
  const onchain = { recordHashHex: c.digestHex, quantityScaled: c.quantityScaled, unit: "kg", parentBatchIds: [PA, PB] };
  const base = { recomputedHashHex: c.digestHex, storedHashHex: c.digestHex, quantityScaled: c.quantityScaled, unit: "kg", parentBatchIds: [PA, PB], onchain };
  assert.equal(commitmentVerdict(base), "verified");

  // Deliberately altered published data (e.g. a declared origin edited in the DB) is detected.
  const tampered = await computeCanonicalBatchCommitment({ ...LOT, origin_region: "Yirgacheffe", parent_batch_ids: [PA, PB] });
  assert.equal(commitmentVerdict({ ...base, recomputedHashHex: tampered.digestHex }), "mismatch");
  assert.equal(commitmentVerdict({ ...base, storedHashHex: tampered.digestHex }), "mismatch");
  assert.equal(commitmentVerdict({ ...base, parentBatchIds: [PB, PA] }), "mismatch");
  assert.equal(commitmentVerdict({ ...base, quantityScaled: c.quantityScaled + 1n }), "mismatch");
  assert.equal(commitmentVerdict({ ...base, onchain: null }), "not_on_chain");
  assert.equal(commitmentVerdict({ ...base, onchain: undefined }), "unavailable");
});

test("transfer and sale PDAs use the program seeds", () => {
  const id = "33333333-3333-4333-8333-333333333333";
  const enc = new TextEncoder();
  assert.equal(
    transferPda(id, PROGRAM_ID).toBase58(),
    PublicKey.findProgramAddressSync([enc.encode("transfer"), uuidToBytes(id)], PROGRAM_ID)[0].toBase58(),
  );
  assert.equal(
    salePda(id, PROGRAM_ID).toBase58(),
    PublicKey.findProgramAddressSync([enc.encode("sale"), uuidToBytes(id)], PROGRAM_ID)[0].toBase58(),
  );
  const rs = readFileSync(new URL("../programs/traceafrica/src/constants.rs", import.meta.url), "utf8");
  assert.match(rs, /TRANSFER_SEED: &\[u8\] = b"transfer"/);
  assert.match(rs, /SALE_SEED: &\[u8\] = b"sale"/);
});

test("SOL prices convert to exact lamports", () => {
  assert.equal(solToLamports("0.25"), 250_000_000n);
  assert.equal(solToLamports("1"), 1_000_000_000n);
  assert.equal(solToLamports("0.000000001"), 1n);
  assert.throws(() => solToLamports("0.0000000001"));
  assert.throws(() => solToLamports("-1"));
});

test("web IDL exposes every deployed T2.3 – T3.3 instruction and account", () => {
  const names = idl.instructions.map((i) => i.name);
  for (const n of ["transform_batches", "initiate_transfer", "accept_transfer", "cancel_transfer", "create_sale", "accept_sale", "cancel_sale", "pay_sale_sol", "attest_bank_payment"]) {
    assert.ok(names.includes(n), `missing ${n}`);
  }
  const accounts = idl.accounts.map((a) => a.name);
  assert.ok(accounts.includes("CustodyTransfer") && accounts.includes("SaleAccount"));
  const errors = new Map(idl.errors.map((e) => [e.name, e.code]));
  assert.equal(errors.get("SaleNotPaid") ?? errors.get("saleNotPaid"), 6019);
  assert.equal(errors.get("InvalidSaleId") ?? errors.get("invalidSaleId"), 6022);
});

function walk(dir) {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

test("browser code never imports the service-role client or server-only sync modules", () => {
  const src = new URL("../apps/web/src", import.meta.url).pathname;
  for (const file of walk(src).filter((f) => /\.(ts|tsx)$/.test(f))) {
    const text = readFileSync(file, "utf8");
    if (!/^["']use client["']/.test(text.trimStart())) continue;
    assert.ok(!/lib\/supabase\/admin|server-sync|SUPABASE_SECRET/.test(text), `${file} pulls server secrets into the browser`);
  }
});

test("public passport never exposes evidence files, storage paths or payment records", () => {
  const loader = readFileSync(new URL("../apps/web/src/features/passports/server/passport.ts", import.meta.url), "utf8");
  assert.ok(!/storage_path|original_filename|createSignedUrl|bank_payment|sales\b/.test(loader));
  assert.match(loader, /lifecycle_status === "draft"\) return null/);
});

test("T2.3 – T3.3 migration is additive and keeps receipts private", () => {
  const sql = readFileSync(new URL("../supabase/migrations/20261129150000_transformation_custody_sales_payments.sql", import.meta.url), "utf8");
  assert.ok(!/\bdrop\s+table\b|\btruncate\b|\bdelete\s+from\b/i.test(sql));
  assert.match(sql, /'sale-payment-evidence', 'sale-payment-evidence', false/);
  assert.match(sql, /Admin review is blocked until the verification fee is confirmed/);
  assert.match(sql, /Published lots are permanent history and cannot be deleted/);
});

test("T3.6 AI supply-chain auditor passes consistent lots and detects mass-balance/commitment violations", async () => {
  const c = await computeCanonicalBatchCommitment({ ...LOT, parent_batch_ids: [PA, PB] });
  const parents = [
    { id: PA, reference: "LOT-PA", name: "Parent A", commodityCode: "coffee", quantityText: "350.000000", quantityUnit: "kg", lifecycleStatus: "consumed" },
    { id: PB, reference: "LOT-PB", name: "Parent B", commodityCode: "coffee", quantityText: "300.000000", quantityUnit: "kg", lifecycleStatus: "consumed" },
  ];
  const onchain = {
    recordHashHex: c.digestHex,
    quantityScaled: c.quantityScaled,
    unit: "kg",
    parentBatchIds: [PA, PB],
  };

  const healthy = evaluateSupplyChainAudit({
    id: LOT.id,
    reference: LOT.reference,
    name: LOT.name,
    batchKind: "transformed",
    commodityCode: "coffee",
    originCountryCode: "ET",
    quantityText: "600.000000",
    quantityUnit: "kg",
    productionPeriodStart: "2026-01-01",
    productionPeriodEnd: "2026-02-01",
    lifecycleStatus: "available",
    storedHashHex: c.digestHex,
    recomputedHashHex: c.digestHex,
    sourcesCount: 1,
    evidenceCount: 1,
    correctionsCount: 0,
    reviewFlags: [],
    parents,
    onchain,
  });
  assert.equal(healthy.verdict, "pass");
  assert.equal(healthy.score, 100);
  assert.ok(healthy.onchainVerified);

  // Mass-balance violation: output (700 kg) > parent A (350 kg) + parent B (300 kg) = 650 kg
  const overMass = evaluateSupplyChainAudit({
    id: LOT.id,
    reference: LOT.reference,
    name: LOT.name,
    batchKind: "transformed",
    commodityCode: "coffee",
    originCountryCode: "ET",
    quantityText: "700.000000",
    quantityUnit: "kg",
    productionPeriodStart: "2026-01-01",
    productionPeriodEnd: "2026-02-01",
    lifecycleStatus: "available",
    storedHashHex: c.digestHex,
    recomputedHashHex: c.digestHex,
    sourcesCount: 1,
    evidenceCount: 1,
    correctionsCount: 0,
    reviewFlags: [],
    parents,
    onchain: { ...onchain, quantityScaled: 700_000_000n },
  });
  assert.equal(overMass.verdict, "fail");
  assert.ok(overMass.findings.some((f) => f.code === "LINEAGE_MASS_BALANCE_EXCEEDED"));
  assert.ok(overMass.findings.some((f) => f.citations.includes("parent:LOT-PA") && f.citations.includes("parent:LOT-PB")));

  // Source lot with missing source declaration and evidence produces warnings
  const sourceWarn = evaluateSupplyChainAudit({
    id: LOT.id,
    reference: LOT.reference,
    name: LOT.name,
    batchKind: "source",
    commodityCode: "coffee",
    originCountryCode: "ET",
    quantityText: "600.000000",
    quantityUnit: "kg",
    productionPeriodStart: null,
    productionPeriodEnd: null,
    lifecycleStatus: "available",
    storedHashHex: c.digestHex,
    recomputedHashHex: c.digestHex,
    sourcesCount: 0,
    evidenceCount: 0,
    correctionsCount: 0,
    reviewFlags: [],
    parents: null,
    onchain: { ...onchain, parentBatchIds: null },
  });
  assert.equal(sourceWarn.verdict, "warn");
  assert.ok(sourceWarn.findings.some((f) => f.code === "MISSING_SOURCE_DECLARATION"));
  assert.ok(sourceWarn.findings.some((f) => f.code === "MISSING_EVIDENCE_DOCUMENT"));
});

// ---------------------------------------------------------------------------
// Sale & custody UX: no dead-end buttons, atomic pay-and-receive
// ---------------------------------------------------------------------------
const web = (p) => readFileSync(new URL(`../apps/web/src/${p}`, import.meta.url), "utf8");

test("UX: a lot reserved by a sale is never offered for a non-sale transfer, a transform or a new sale", () => {
  const held = web("features/lineage/server/transform.ts");
  assert.match(held, /reserved_by_sale/);
  assert.match(held, /OPEN_SALE_STATUSES = \["proposed", "accepted", "paid"\]/);
  const custody = web("features/custody/components/custody-workbench.tsx");
  // The reserved branch must come before the "Initiate transfer" branch.
  assert.ok(custody.indexOf("lot.reserved_by_sale ?") > -1);
  assert.ok(custody.indexOf("lot.reserved_by_sale ?") < custody.indexOf("Initiate transfer"));
  assert.match(web("features/lineage/components/transform-workbench.tsx"), /!l\.reserved_by_sale/);
  assert.match(web("features/sales/components/sales-workbench.tsx"), /sellableLots = props\.lots\.filter\(\(l\) => l\.lifecycle_status === "available" && !l\.reserved_by_sale\)/);
});

test("UX: prepareSale checks both organizations on Solana before asking anyone to sign", () => {
  const sales = web("features/sales/server/sales.ts");
  assert.match(sales, /fetchOnChainOrganization\(connection, auth\.organizationId\)/);
  assert.match(sales, /fetchOnChainOrganization\(connection, input\.buyerOrganizationId\)/);
  assert.ok(sales.indexOf("ONCHAIN_VERIFIED") < sales.indexOf('admin.from("sales").insert'), "on-chain checks run before the draft is stored");
  // superseded unsigned drafts are hidden instead of showing a button that must fail
  assert.match(sales, /sale\.status !== "prepared" \|\| isNewest/);
});

test("UX: Pay & receive sends pay_sale_sol and accept_transfer in ONE transaction", () => {
  const ui = web("features/sales/components/sales-workbench.tsx");
  const fn = ui.slice(ui.indexOf("async function payAndReceive"), ui.indexOf("async function receive("));
  assert.match(fn, /build: async \(signer\) => \[\s*await buildPaySaleSolIx[\s\S]*await buildAcceptTransferIx/);
  assert.match(fn, /onchainTransfer\.sale !== onchainSale\.address/, "refuses before signing if nothing was shipped for this sale");
  const hook = web("components/shared/use-chain-action.ts");
  assert.match(hook, /new Transaction\(\)\.add\(\.\.\.\(Array\.isArray\(built\) \? built : \[built\]\)\)/);
  // Atomicity itself is proven on the program in programs/traceafrica/tests/flows.rs.
  assert.match(readFileSync(new URL("../programs/traceafrica/tests/flows.rs", import.meta.url), "utf8"), /fn buyer_pays_and_receives_in_one_atomic_transaction/);
});
