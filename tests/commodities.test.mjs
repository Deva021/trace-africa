// Unit tests for T2.1 commodity catalog, source-lot validation, evidence helpers and
// error mapping. App modules are imported directly (see tests/support/ts-resolver-hooks.mjs).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  COFFEE_FORMS,
  COFFEE_PROCESSING_METHODS,
  COMMODITY_CATALOG,
  DECLARED_SOURCE_TYPES,
  EVIDENCE_DOCUMENT_TYPES,
  MINERAL_PHYSICAL_FORMS,
  QUANTITY_UNITS,
  SOURCE_TYPES_BY_COMMODITY,
} from "../apps/web/src/features/commodities/catalog.ts";
import {
  coffeeDetailsSchema,
  evidenceUploadSchema,
  formatQuantity,
  mineralDetailsSchema,
  quantitySchema,
  sourceLotFieldErrors,
  sourceLotFormToInput,
  sourceLotInputSchema,
  sourceLotToFormValues,
  toSourceLotRpcFields,
} from "../apps/web/src/features/commodities/schemas.ts";
import { sourceLotErrorMessage, GENERIC_SOURCE_LOT_ERROR } from "../apps/web/src/features/commodities/errors.ts";
import {
  EVIDENCE_MAX_BYTES,
  evidenceObjectPath,
  sanitizeEvidenceFilename,
  sniffEvidenceMimeType,
} from "../apps/web/src/features/commodities/evidence.ts";
import { hasOrganizationPermission } from "../apps/web/src/features/organizations/permissions.ts";

const ORG = "6f1c1f43-7e2f-4d8e-9f59-3f2b0b6f2a10";
const LOT = "0b9f5f9e-58b7-4c5e-9a39-2f0c4bb0a6c1";
const FILE = "3c1d0b62-2f7e-4a43-b1d5-6a1f0e7e9c11";
const migration = readFileSync(new URL("../supabase/migrations/20261129090000_commodity_source_lots_evidence.sql", import.meta.url), "utf8");

const coffeeForm = {
  commodityCode: "coffee",
  name: "  Bensa washed lot 12 ",
  reference: "SID-2025-012",
  originCountryCode: "et",
  originRegion: "Sidama",
  quantity: "1250.5",
  quantityUnit: "kg",
  productionPeriodStart: "2025-10-01",
  productionPeriodEnd: "2025-12-15",
  coffeeForm: "green",
  processingMethod: "washed",
  harvestYear: "2025",
  variety: "Ethiopian heirloom",
  altitudeMin: "1900",
  altitudeMax: "2200",
  certifications: "Organic, Fairtrade",
  sources: JSON.stringify([{ source_type: "cooperative", name: "Daye Bensa Cooperative", country_code: "et" }]),
};

const mineralForm = {
  commodityCode: "mineral",
  name: "Cassiterite concentrate batch 7",
  originCountryCode: "CD",
  quantity: "0.75",
  quantityUnit: "t",
  mineralType: "Tin (cassiterite)",
  physicalForm: "concentrate",
  gradeOrPurity: "62% Sn",
  assayLaboratory: "Example Lab",
  assayDate: "2025-11-02",
};

const parse = (form) => sourceLotInputSchema.safeParse(sourceLotFormToInput(ORG, form));

// ---------------------------------------------------------------- catalog vs SQL
test("TypeScript catalog matches the migration's seed rows and enums", () => {
  const sqlEnum = (name) => {
    const match = migration.match(new RegExp(`create type public\\.${name} as enum \\(([^)]*)\\)`));
    assert.ok(match, `enum ${name} missing`);
    return [...match[1].matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);
  };
  assert.deepEqual(sqlEnum("quantity_unit"), [...QUANTITY_UNITS]);
  assert.deepEqual(sqlEnum("declared_source_type"), [...DECLARED_SOURCE_TYPES]);
  assert.deepEqual(sqlEnum("evidence_document_type"), [...EVIDENCE_DOCUMENT_TYPES]);
  for (const [code, definition] of Object.entries(COMMODITY_CATALOG)) {
    const row = migration.match(new RegExp(`\\('${code}', '(\\w+)', '([^']+)', '[^']*', array\\[([^\\]]*)\\][^,]*, (\\d+), (true|false), \\d+\\)`));
    assert.ok(row, `seed row for ${code} missing`);
    assert.equal(row[1], definition.commodityClass, code);
    assert.equal(row[2], definition.label, code);
    assert.deepEqual([...row[3].matchAll(/'(\w+)'/g)].map((m) => m[1]), [...definition.allowedUnits], code);
    assert.equal(Number(row[4]), definition.detailsSchemaVersion, code);
    assert.equal(row[5] === "true", definition.lotCreationEnabled, code);
  }
  for (const value of [...COFFEE_FORMS, ...COFFEE_PROCESSING_METHODS, ...MINERAL_PHYSICAL_FORMS]) {
    assert.ok(migration.includes(`'${value}'`), `controlled value ${value} missing from SQL validator`);
  }
  for (const type of SOURCE_TYPES_BY_COMMODITY.coffee) assert.ok(migration.includes(`'${type}'`));
});

// ---------------------------------------------------------------- creation
test("a valid coffee lot parses with normalized values", () => {
  const result = parse(coffeeForm);
  assert.ok(result.success, JSON.stringify(result.error?.issues));
  assert.equal(result.data.name, "Bensa washed lot 12");
  assert.equal(result.data.originCountryCode, "ET");
  assert.equal(result.data.quantity, "1250.5");
  assert.deepEqual(result.data.details, {
    coffee_form: "green",
    processing_method: "washed",
    harvest_year: 2025,
    variety: "Ethiopian heirloom",
    altitude_min_m: 1900,
    altitude_max_m: 2200,
    certifications: ["Organic", "Fairtrade"],
  });
  assert.equal(result.data.sources[0].country_code, "ET");
  const rpc = toSourceLotRpcFields(result.data);
  assert.equal(typeof rpc.p_quantity, "string", "quantities must reach the RPC as exact strings");
  assert.deepEqual(JSON.parse(JSON.stringify(rpc.p_details)).harvest_year, 2025);
});

test("a valid mineral lot parses; empty assay fields are dropped", () => {
  const result = parse(mineralForm);
  assert.ok(result.success, JSON.stringify(result.error?.issues));
  assert.deepEqual(result.data.details.assay, { laboratory: "Example Lab", assay_date: "2025-11-02" });
  const noAssay = parse({ ...mineralForm, assayLaboratory: "", assayDate: "" });
  assert.ok(noAssay.success);
  assert.equal(JSON.stringify(noAssay.data.details).includes("assay"), false);
});

test("unknown or not-yet-enabled categories are rejected", () => {
  assert.ok(!parse({ ...coffeeForm, commodityCode: "tea" }).success);
  assert.ok(!parse({ ...coffeeForm, commodityCode: "sesame" }).success, "sesame lots are not enabled yet");
  assert.ok(!parse({ ...coffeeForm, commodityCode: "" }).success);
});

test("missing required fields are reported per field", () => {
  const result = parse({ commodityCode: "coffee", sources: "" });
  assert.ok(!result.success);
  const errors = sourceLotFieldErrors(result.error);
  for (const field of ["name", "originCountryCode", "quantity", "quantityUnit", "coffeeForm", "processingMethod", "harvestYear"]) {
    assert.ok(errors[field], `no error for ${field}`);
  }
  const mineral = sourceLotFieldErrors(parse({ commodityCode: "mineral" }).error);
  assert.ok(mineral.mineralType && mineral.physicalForm);
});

test("category/payload mismatches are rejected", () => {
  assert.ok(!coffeeDetailsSchema.safeParse({ mineral_type: "gold", physical_form: "dore" }).success);
  assert.ok(!mineralDetailsSchema.safeParse({ coffee_form: "green", processing_method: "washed", harvest_year: 2025 }).success);
  assert.ok(!coffeeDetailsSchema.safeParse({ coffee_form: "green", processing_method: "washed", harvest_year: 2025, mineral_type: "gold" }).success, "extra keys must be rejected");
  assert.ok(!coffeeDetailsSchema.safeParse({}).success, "an empty object is not a coffee record");
  const crossed = sourceLotInputSchema.safeParse({
    ...sourceLotFormToInput(ORG, mineralForm),
    details: { coffee_form: "green", processing_method: "washed", harvest_year: 2025 },
  });
  assert.ok(!crossed.success);
});

test("quantities: positive exact decimals only", () => {
  for (const ok of ["1", "0.000001", "999999999.999999", "1250.5"]) assert.ok(quantitySchema.safeParse(ok).success, ok);
  for (const bad of ["0", "0.000", "-1", "1e3", "1,5", "1.1234567", "1000000000", "abc", "", " "]) {
    assert.ok(!quantitySchema.safeParse(bad).success, bad);
  }
  assert.equal(formatQuantity("1250.500000"), "1250.5");
  assert.equal(formatQuantity("12.000000"), "12");
  assert.equal(formatQuantity("40"), "40");
});

test("units are controlled per commodity", () => {
  assert.ok(!parse({ ...coffeeForm, quantityUnit: "ct" }).success, "carats are not a coffee unit");
  assert.ok(!parse({ ...coffeeForm, quantityUnit: "bags" }).success);
  assert.ok(!parse({ ...coffeeForm, quantityUnit: "litre" }).success);
  assert.ok(parse({ ...mineralForm, quantityUnit: "ct" }).success);
});

test("declared sources are optional and category-appropriate", () => {
  const none = parse({ ...coffeeForm, sources: "" });
  assert.ok(none.success);
  assert.deepEqual(none.data.sources, []);
  assert.ok(!parse({ ...coffeeForm, sources: JSON.stringify([{ source_type: "mine", name: "X" }]) }).success, "mine is not a coffee source");
  assert.ok(parse({ ...mineralForm, sources: JSON.stringify([{ source_type: "mining_site", name: "Site 14" }]) }).success);
  assert.ok(!parse({ ...coffeeForm, sources: JSON.stringify([{ source_type: "farm", name: "F", gps: "1,2" }]) }).success, "unknown source fields rejected");
  assert.ok(!parse({ ...coffeeForm, sources: "not json" }).success);
  const tooMany = Array.from({ length: 21 }, (_, i) => ({ source_type: "farm", name: `Farm ${i}` }));
  assert.ok(!parse({ ...coffeeForm, sources: JSON.stringify(tooMany) }).success);
  const errors = sourceLotFieldErrors(parse({ ...coffeeForm, sources: JSON.stringify([{ source_type: "farm", name: "" }]) }).error);
  assert.ok(errors["sources.0.name"]);
});

test("dates must be real, not in the future, and ordered", () => {
  const tomorrow = new Date(Date.now() + 86400000 * 2).toISOString().slice(0, 10);
  assert.ok(!parse({ ...coffeeForm, productionPeriodEnd: tomorrow }).success);
  assert.ok(!parse({ ...coffeeForm, productionPeriodStart: "2025-12-31", productionPeriodEnd: "2025-01-01" }).success);
  assert.ok(!parse({ ...coffeeForm, productionPeriodStart: "2025-13-45" }).success);
  assert.ok(!parse({ ...mineralForm, assayDate: tomorrow }).success);
  assert.ok(!parse({ ...coffeeForm, harvestYear: "1800" }).success);
});

test("origin country and reference formats are enforced", () => {
  assert.ok(!parse({ ...coffeeForm, originCountryCode: "ETH" }).success);
  assert.ok(!parse({ ...coffeeForm, originCountryCode: "XX" }).success);
  assert.ok(!parse({ ...coffeeForm, reference: "../etc" }).success);
  assert.ok(parse({ ...coffeeForm, reference: "" }).success, "reference is optional");
});

test("a stored lot round-trips through the edit form", () => {
  const parsed = parse(coffeeForm);
  const stored = {
    commodity_code: "coffee",
    name: parsed.data.name,
    reference: "SID-2025-012",
    origin_country_code: "ET",
    origin_region: "Sidama",
    origin_locality: null,
    quantity_text: "1250.500000",
    quantity_unit: "kg",
    production_period_start: "2025-10-01",
    production_period_end: "2025-12-15",
    notes: null,
    details: JSON.parse(JSON.stringify(parsed.data.details)),
  };
  const again = parse({ ...sourceLotToFormValues(stored), sources: "" });
  assert.ok(again.success);
  // Compare what is actually sent to the database (undefined optional keys are dropped).
  assert.deepEqual(JSON.parse(JSON.stringify(again.data.details)), JSON.parse(JSON.stringify(parsed.data.details)));
  assert.equal(again.data.quantity, "1250.5");
});

// ---------------------------------------------------------------- permissions
test("Viewers cannot pass source-lot write guards; Owners and Editors can", () => {
  for (const permission of ["traceability.draft.create", "traceability.draft.edit"]) {
    assert.equal(hasOrganizationPermission("viewer", permission), false);
    assert.equal(hasOrganizationPermission("editor", permission), true);
    assert.equal(hasOrganizationPermission("owner", permission), true);
  }
  assert.equal(hasOrganizationPermission("viewer", "organization.read"), true);
});

// ---------------------------------------------------------------- evidence
test("evidence type is identified from file contents, not names", () => {
  const bytes = (...values) => new Uint8Array([...values, ...new Array(16).fill(0)]);
  assert.equal(sniffEvidenceMimeType(new TextEncoder().encode("%PDF-1.7\n")), "application/pdf");
  assert.equal(sniffEvidenceMimeType(bytes(0xff, 0xd8, 0xff, 0xe0)), "image/jpeg");
  assert.equal(sniffEvidenceMimeType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)), "image/png");
  assert.equal(sniffEvidenceMimeType(new TextEncoder().encode("RIFF\0\0\0\0WEBPVP8 ")), "image/webp");
  assert.equal(sniffEvidenceMimeType(new TextEncoder().encode("<html><script>")), null);
  assert.equal(sniffEvidenceMimeType(new TextEncoder().encode("MZ\x90\x00")), null, "executables rejected");
  assert.equal(sniffEvidenceMimeType(new TextEncoder().encode("RIFF\0\0\0\0WAVE")), null);
  assert.equal(sniffEvidenceMimeType(new Uint8Array()), null);
  assert.equal(EVIDENCE_MAX_BYTES, 10 * 1024 * 1024);
  assert.match(migration, /'lot-evidence',\s*false,\s*10485760/);
});

test("evidence object paths and display names are safe", () => {
  assert.equal(evidenceObjectPath(ORG, LOT, FILE, "application/pdf"), `${ORG}/${LOT}/${FILE}.pdf`);
  assert.equal(evidenceObjectPath(ORG, LOT, FILE, "image/jpeg"), `${ORG}/${LOT}/${FILE}.jpg`);
  assert.equal(sanitizeEvidenceFilename("../../etc/passwd", "application/pdf"), "passwd");
  assert.equal(sanitizeEvidenceFilename("C:\\Users\\me\\report.pdf", "application/pdf"), "report.pdf");
  assert.equal(sanitizeEvidenceFilename("bad\u0000name\n.pdf", "application/pdf"), "badname.pdf");
  assert.equal(sanitizeEvidenceFilename("..", "image/png"), "evidence.png");
  const long = sanitizeEvidenceFilename(`${"a".repeat(400)}.pdf`, "application/pdf");
  assert.equal(long.length, 255);
  assert.ok(long.endsWith(".pdf"));
  assert.ok(evidenceUploadSchema.safeParse({ organizationId: ORG, batchId: LOT, documentType: "assay_report" }).success);
  assert.ok(!evidenceUploadSchema.safeParse({ organizationId: ORG, batchId: "x", documentType: "assay_report" }).success);
  assert.ok(!evidenceUploadSchema.safeParse({ organizationId: ORG, batchId: LOT, documentType: "selfie" }).success);
});

test("database errors map to safe messages", () => {
  assert.match(sourceLotErrorMessage({ code: "TA105" }), /details/);
  assert.match(sourceLotErrorMessage({ code: "23505" }), /reference/);
  assert.match(sourceLotErrorMessage({ code: "TA111" }), /changed/);
  assert.equal(sourceLotErrorMessage({ code: "XX000" }), GENERIC_SOURCE_LOT_ERROR);
  assert.equal(sourceLotErrorMessage(null), GENERIC_SOURCE_LOT_ERROR);
});

// ---------------------------------------------------------------- migration guards
test("T2.1 migration: RLS-scoped tenancy and no client control of ownership or lifecycle", () => {
  const sql = migration.replace(/--[^\n]*/g, "").toLowerCase();
  for (const table of ["commodities", "batches", "batch_source_declarations", "evidence_documents"]) {
    assert.match(sql, new RegExp(`alter table public\\.${table} enable row level security`));
  }
  const batchUpdateGrant = sql.match(/grant update \(([^)]*)\)\s+on public\.batches to authenticated/);
  assert.ok(batchUpdateGrant);
  for (const column of ["organization_id", "lifecycle_status", "created_by", "batch_kind", "commodity_code"]) {
    assert.doesNotMatch(batchUpdateGrant[1], new RegExp(`\\b${column}\\b`), `${column} must not be client-updatable`);
  }
  assert.doesNotMatch(sql, /grant (update|all)[^;]*on public\.evidence_documents to authenticated/, "evidence rows must be immutable for clients");
  assert.doesNotMatch(sql, /on storage\.objects for update/, "evidence files must never be overwritten");
  assert.doesNotMatch(sql, /tx_signature|registered_at|chain_status/, "T2.1 must not model on-chain registration");
});
