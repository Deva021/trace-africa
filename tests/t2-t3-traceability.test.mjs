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
