// Live T2.1 tests: commodity source lots, declared sources and private lot evidence
// (npm run test:supabase). Every assertion uses a publishable-key client signed in as
// a normal user, so RLS, column grants, validation triggers and Storage policies are
// what is tested. The secret key only creates/deletes fixture users and cleans up.
import { createHash, randomUUID } from "node:crypto";
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { createFixtures, deniedOrEmpty, LOT_EVIDENCE_BUCKET, RUN_ID } from "./support.mjs";

const PDF = new TextEncoder().encode("%PDF-1.4\n% TraceAfrica T2.1 lot evidence fixture\n%%EOF\n");
const COFFEE_DETAILS = { coffee_form: "green", processing_method: "washed", harvest_year: 2025, variety: "Ethiopian heirloom" };
const MINERAL_DETAILS = { mineral_type: "cassiterite", physical_form: "concentrate", grade_or_purity: "62% Sn (declared)" };

describe(`Source lots and lot evidence (${RUN_ID})`, () => {
  let fx;
  let ownerA;
  let editorA;
  let viewerA;
  let suspendedA;
  let ownerB;
  let orgA;
  let orgB;
  let coffeeLot;
  let mineralLot;

  async function user(label) {
    const created = await fx.createConfirmedUser(label);
    return { ...created, ...(await fx.signIn(created)) };
  }

  function createLot(actor, organizationId, overrides = {}) {
    return actor.client.rpc("create_source_lot", {
      p_organization_id: organizationId,
      p_request_id: randomUUID(),
      p_commodity_code: "coffee",
      p_name: `${RUN_ID} coffee lot`,
      p_origin_country_code: "ET",
      p_quantity: "60",
      p_quantity_unit: "kg",
      p_details: COFFEE_DETAILS,
      ...overrides,
    });
  }

  async function uploadEvidence(actor, organizationId, batchId, { bytes = PDF, contentType = "application/pdf", ext = "pdf" } = {}) {
    const id = randomUUID();
    const path = `${organizationId}/${batchId}/${id}.${ext}`;
    const upload = await actor.client.storage.from(LOT_EVIDENCE_BUCKET).upload(path, bytes, { contentType, upsert: false });
    if (!upload.error) fx.trackLotObject(path);
    return { id, path, upload };
  }

  function evidenceRow(organizationId, batchId, id, path, extra = {}) {
    return {
      id,
      organization_id: organizationId,
      batch_id: batchId,
      document_type: "quality_report",
      storage_path: path,
      original_filename: "quality-report.pdf",
      mime_type: "application/pdf",
      size_bytes: PDF.byteLength,
      content_sha256: `\\x${createHash("sha256").update(PDF).digest("hex")}`,
      ...extra,
    };
  }

  before(async () => {
    fx = createFixtures();
    [ownerA, editorA, viewerA, suspendedA, ownerB] = await Promise.all(
      ["lot-owner-a", "lot-editor-a", "lot-viewer-a", "lot-suspended-a", "lot-owner-b"].map((label) => user(label)),
    );
    const a = await ownerA.client.rpc("create_organization_idempotent", { p_request_id: randomUUID(), p_name: `${RUN_ID} Lots Org A` });
    assert.equal(a.error, null, a.error?.message);
    orgA = a.data;
    fx.trackOrganization(orgA);
    const b = await ownerB.client.rpc("create_organization_idempotent", { p_request_id: randomUUID(), p_name: `${RUN_ID} Lots Org B` });
    assert.equal(b.error, null, b.error?.message);
    orgB = b.data;
    fx.trackOrganization(orgB);
    await fx.inviteAndAccept(ownerA, orgA, editorA, "editor");
    await fx.inviteAndAccept(ownerA, orgA, viewerA, "viewer");
    await fx.inviteAndAccept(ownerA, orgA, suspendedA, "editor");
  });

  after(async () => {
    await fx?.cleanup();
  });

  // ---------------------------------------------------------------- creation
  test("the catalog lists coffee and mineral as creatable, sesame as planned", async () => {
    const { data, error } = await viewerA.client.from("commodities").select("code, lot_creation_enabled").order("sort_order");
    assert.equal(error, null);
    assert.deepEqual(data, [
      { code: "coffee", lot_creation_enabled: true },
      { code: "mineral", lot_creation_enabled: true },
      { code: "sesame", lot_creation_enabled: false },
    ]);
    const write = await ownerA.client.from("commodities").update({ label: "hijack" }).eq("code", "coffee").select();
    assert.ok(deniedOrEmpty(write), "a client changed the global catalog");
  });

  test("Owner A creates a coffee lot with declared sources; it is stored exactly as declared", async () => {
    const requestId = randomUUID();
    const args = {
      p_request_id: requestId,
      p_reference: `${RUN_ID.slice(-12)}-C1`,
      p_quantity: "1250.5",
      p_origin_region: "Sidama",
      p_production_period_start: "2025-10-01",
      p_production_period_end: "2025-12-15",
      p_sources: [
        { source_type: "cooperative", name: "Daye Bensa Cooperative", country_code: "ET", region: "Sidama" },
        { source_type: "washing_station", name: "Bensa station" },
      ],
    };
    const created = await createLot(ownerA, orgA, args);
    assert.equal(created.error, null, created.error?.message);
    coffeeLot = created.data;

    const retry = await createLot(ownerA, orgA, args);
    assert.equal(retry.data, coffeeLot, "a retried request created a second lot");

    const { data } = await ownerA.client
      .from("batches")
      .select("organization_id, commodity_code, batch_kind, lifecycle_status, quantity_text:quantity::text, quantity_unit, details, created_by, reference")
      .eq("id", coffeeLot)
      .single();
    assert.deepEqual(data, {
      organization_id: orgA,
      commodity_code: "coffee",
      batch_kind: "source",
      lifecycle_status: "draft",
      quantity_text: "1250.500000",
      quantity_unit: "kg",
      details: COFFEE_DETAILS,
      created_by: ownerA.id,
      reference: args.p_reference,
    });
    const sources = await ownerA.client.from("batch_source_declarations").select("source_type, name, organization_id").eq("batch_id", coffeeLot).order("created_at");
    assert.equal(sources.data.length, 2);
    assert.ok(sources.data.every((source) => source.organization_id === orgA));
  });

  test("an Editor creates a mineral lot without declared sources", async () => {
    const created = await createLot(editorA, orgA, {
      p_commodity_code: "mineral",
      p_name: `${RUN_ID} cassiterite`,
      p_origin_country_code: "CD",
      p_quantity: "0.75",
      p_quantity_unit: "t",
      p_details: MINERAL_DETAILS,
    });
    assert.equal(created.error, null, created.error?.message);
    mineralLot = created.data;
    const sources = await editorA.client.from("batch_source_declarations").select("id").eq("batch_id", mineralLot);
    assert.deepEqual(sources.data, []);
  });

  test("invalid lots are rejected by the database", async () => {
    const cases = [
      [{ p_commodity_code: "tea" }, "TA102"],
      [{ p_commodity_code: "sesame", p_details: {} }, "TA102"],
      [{ p_details: {} }, "TA105"],
      [{ p_details: MINERAL_DETAILS }, "TA105"],
      [{ p_commodity_code: "mineral", p_details: COFFEE_DETAILS }, "TA105"],
      [{ p_quantity: "0" }, "TA112"],
      [{ p_quantity: "-3" }, "TA112"],
      [{ p_quantity_unit: "ct" }, "TA103"],
      [{ p_origin_country_code: "ETH" }, "23514"],
      [{ p_sources: [{ source_type: "mine", name: "Wrong category" }] }, "TA109"],
    ];
    for (const [overrides, code] of cases) {
      const result = await createLot(ownerA, orgA, overrides);
      assert.equal(result.error?.code, code, JSON.stringify(overrides));
    }
    const badUnit = await createLot(ownerA, orgA, { p_quantity_unit: "bags" });
    assert.ok(badUnit.error, "unknown unit accepted");
    const { data } = await ownerA.client.from("batches").select("id").eq("organization_id", orgA);
    assert.equal(data.length, 2, "a rejected request left a lot behind");
  });

  // ---------------------------------------------------------------- roles & tenancy
  test("an Editor edits a draft; stale edits are rejected", async () => {
    const { data: current } = await editorA.client.from("batches").select("updated_at").eq("id", mineralLot).single();
    const edit = await editorA.client.rpc("update_source_lot", {
      p_batch_id: mineralLot,
      p_expected_updated_at: current.updated_at,
      p_name: `${RUN_ID} cassiterite (re-weighed)`,
      p_reference: "",
      p_origin_country_code: "CD",
      p_quantity: "0.8",
      p_quantity_unit: "t",
      p_details: MINERAL_DETAILS,
    });
    assert.equal(edit.error, null, edit.error?.message);
    const stale = await editorA.client.rpc("update_source_lot", {
      p_batch_id: mineralLot,
      p_expected_updated_at: current.updated_at,
      p_name: "stale",
      p_reference: "",
      p_origin_country_code: "CD",
      p_quantity: "1",
      p_quantity_unit: "t",
      p_details: MINERAL_DETAILS,
    });
    assert.equal(stale.error?.code, "TA111");
  });

  test("a Viewer reads lots but cannot create or modify them", async () => {
    const { data } = await viewerA.client.from("batches").select("id").eq("organization_id", orgA);
    assert.equal(data.length, 2);
    assert.equal((await createLot(viewerA, orgA)).error?.code, "42501");
    const update = await viewerA.client.from("batches").update({ name: "viewer edit" }).eq("id", coffeeLot).select();
    assert.ok(deniedOrEmpty(update));
    const rpc = await viewerA.client.rpc("update_source_lot", {
      p_batch_id: coffeeLot, p_expected_updated_at: null, p_name: "viewer", p_reference: "", p_origin_country_code: "ET", p_quantity: "1", p_quantity_unit: "kg", p_details: COFFEE_DETAILS,
    });
    assert.equal(rpc.error?.code, "TA110");
    const source = await viewerA.client.from("batch_source_declarations").insert({ batch_id: coffeeLot, organization_id: orgA, source_type: "farm", name: "viewer" });
    assert.ok(source.error);
  });

  test("Owner B cannot read, create in, modify or reassign Organization A lots", async () => {
    assert.deepEqual((await ownerB.client.from("batches").select("id").eq("organization_id", orgA)).data, []);
    assert.deepEqual((await ownerB.client.from("batches").select("id").eq("id", coffeeLot)).data, []);
    assert.deepEqual((await ownerB.client.from("batch_source_declarations").select("id").eq("batch_id", coffeeLot)).data, []);
    assert.equal((await createLot(ownerB, orgA)).error?.code, "42501", "Owner B created a lot in Org A");
    const update = await ownerB.client.from("batches").update({ name: "hijack" }).eq("id", coffeeLot).select();
    assert.ok(deniedOrEmpty(update));
    const reassign = await ownerA.client.from("batches").update({ organization_id: orgB }).eq("id", coffeeLot);
    assert.equal(reassign.error?.code, "42501", "a lot could be moved to another organization");
    const forgeCreator = await ownerA.client.from("batches").update({ created_by: ownerB.id }).eq("id", coffeeLot);
    assert.equal(forgeCreator.error?.code, "42501");
    const lifecycle = await ownerA.client.from("batches").update({ lifecycle_status: "available" }).eq("id", coffeeLot);
    assert.equal(lifecycle.error?.code, "42501", "a client changed the lifecycle status");
    const own = await createLot(ownerB, orgB, { p_reference: `${RUN_ID.slice(-12)}-C1` });
    assert.equal(own.error, null, "the same reference should be allowed in another organization");
  });

  test("anonymous users cannot read lots or call lot RPCs", async () => {
    const anon = fx.anonClient();
    assert.ok(deniedOrEmpty(await anon.from("batches").select("id").eq("id", coffeeLot)));
    assert.ok(deniedOrEmpty(await anon.from("evidence_documents").select("id")));
    assert.ok((await createLot({ client: anon }, orgA)).error);
  });

  test("suspended and removed members cannot write", async () => {
    const membership = await ownerA.client.from("organization_members").select("id").eq("organization_id", orgA).eq("user_id", suspendedA.id).single();
    await ownerA.client.from("organization_members").update({ status: "suspended" }).eq("id", membership.data.id);
    assert.equal((await createLot(suspendedA, orgA)).error?.code, "42501");
    assert.deepEqual((await suspendedA.client.from("batches").select("id").eq("organization_id", orgA)).data, []);
    await ownerA.client.from("organization_members").update({ status: "removed" }).eq("id", membership.data.id);
    assert.equal((await createLot(suspendedA, orgA)).error?.code, "42501");
    const upload = await uploadEvidence(suspendedA, orgA, coffeeLot);
    assert.ok(upload.upload.error, "a removed member uploaded evidence");
  });

  // ---------------------------------------------------------------- evidence
  test("Owners and Editors attach private evidence; metadata matches the lot", async () => {
    for (const actor of [ownerA, editorA]) {
      const { id, path, upload } = await uploadEvidence(actor, orgA, coffeeLot);
      assert.equal(upload.error, null, upload.error?.message);
      const insert = await actor.client.from("evidence_documents").insert(evidenceRow(orgA, coffeeLot, id, path)).select("organization_id, batch_id, uploaded_by").single();
      assert.equal(insert.error, null, insert.error?.message);
      assert.deepEqual(insert.data, { organization_id: orgA, batch_id: coffeeLot, uploaded_by: actor.id });
    }
  });

  test("a Viewer can download evidence but cannot upload or delete it", async () => {
    const { data: rows } = await viewerA.client.from("evidence_documents").select("storage_path").eq("batch_id", coffeeLot);
    assert.equal(rows.length, 2);
    const download = await viewerA.client.storage.from(LOT_EVIDENCE_BUCKET).download(rows[0].storage_path);
    assert.equal(download.error, null, download.error?.message);
    const signed = await viewerA.client.storage.from(LOT_EVIDENCE_BUCKET).createSignedUrl(rows[0].storage_path, 60);
    assert.equal(signed.error, null);
    assert.equal((await fetch(signed.data.signedUrl)).status, 200);
    const upload = await uploadEvidence(viewerA, orgA, coffeeLot);
    assert.ok(upload.upload.error, "a Viewer uploaded evidence");
    const remove = await viewerA.client.from("evidence_documents").delete().eq("batch_id", coffeeLot).select();
    assert.ok(deniedOrEmpty(remove), "a Viewer deleted evidence metadata");
    const removeFile = await viewerA.client.storage.from(LOT_EVIDENCE_BUCKET).remove([rows[0].storage_path]);
    assert.ok(deniedOrEmpty(removeFile), "a Viewer deleted an evidence file");
  });

  test("another organization and anonymous users cannot access the evidence", async () => {
    const { data: rows } = await ownerA.client.from("evidence_documents").select("storage_path").eq("batch_id", coffeeLot);
    const path = rows[0].storage_path;
    assert.ok((await ownerB.client.storage.from(LOT_EVIDENCE_BUCKET).download(path)).error, "Owner B downloaded Org A evidence");
    assert.ok((await ownerB.client.storage.from(LOT_EVIDENCE_BUCKET).createSignedUrl(path, 60)).error, "Owner B signed a URL for Org A evidence");
    assert.ok(deniedOrEmpty(await ownerB.client.storage.from(LOT_EVIDENCE_BUCKET).list(`${orgA}/${coffeeLot}`)));
    assert.deepEqual((await ownerB.client.from("evidence_documents").select("id").eq("batch_id", coffeeLot)).data, []);
    const anon = fx.anonClient();
    assert.ok((await anon.storage.from(LOT_EVIDENCE_BUCKET).download(path)).error, "anonymous download succeeded");
    const { data } = anon.storage.from(LOT_EVIDENCE_BUCKET).getPublicUrl(path);
    assert.notEqual((await fetch(data.publicUrl)).status, 200, "evidence is reachable through a public URL");
  });

  test("evidence cannot be attached to another organization's lot", async () => {
    const intoA = await uploadEvidence(ownerB, orgA, coffeeLot);
    assert.ok(intoA.upload.error, "Owner B uploaded into Org A's lot");
    const crossPath = await uploadEvidence(ownerB, orgB, coffeeLot);
    assert.ok(crossPath.upload.error, "Owner B used Org A's lot id under Org B's folder");
    const { id, path } = intoA;
    const row = await ownerB.client.from("evidence_documents").insert(evidenceRow(orgB, coffeeLot, id, path.replace(orgA, orgB)));
    assert.ok(row.error, "Owner B attached metadata to Org A's lot");
  });

  test("invalid paths, unsupported types and missing files are rejected", async () => {
    const badName = await ownerA.client.storage.from(LOT_EVIDENCE_BUCKET).upload(`${orgA}/${coffeeLot}/report.pdf`, PDF, { contentType: "application/pdf" });
    if (!badName.error) fx.trackLotObject(`${orgA}/${coffeeLot}/report.pdf`);
    assert.ok(badName.error, "a non-UUID object name was accepted");
    const nested = await ownerA.client.storage.from(LOT_EVIDENCE_BUCKET).upload(`${orgA}/${randomUUID()}.pdf`, PDF, { contentType: "application/pdf" });
    assert.ok(nested.error, "a path without a lot folder was accepted");
    const html = await uploadEvidence(ownerA, orgA, coffeeLot, { bytes: new TextEncoder().encode("<script>alert(1)</script>"), contentType: "text/html", ext: "pdf" });
    assert.ok(html.upload.error, "an HTML file was accepted");

    // Failed or skipped uploads never produce attachment records.
    const missingId = randomUUID();
    const missing = await ownerA.client.from("evidence_documents").insert(evidenceRow(orgA, coffeeLot, missingId, `${orgA}/${coffeeLot}/${missingId}.pdf`));
    assert.equal(missing.error?.code, "TA107");
    const { id, path, upload } = await uploadEvidence(ownerA, orgA, coffeeLot);
    assert.equal(upload.error, null);
    const wrongSize = await ownerA.client.from("evidence_documents").insert(evidenceRow(orgA, coffeeLot, id, path, { size_bytes: PDF.byteLength + 1 }));
    assert.equal(wrongSize.error?.code, "TA108");
    const overwrite = await ownerA.client.storage.from(LOT_EVIDENCE_BUCKET).upload(path, PDF, { contentType: "application/pdf", upsert: true });
    assert.ok(overwrite.error, "an evidence file was overwritten");
    const mutate = await ownerA.client.from("evidence_documents").update({ description: "edited" }).eq("batch_id", coffeeLot);
    assert.ok(mutate.error, "evidence metadata was edited");
  });

  test("Owners remove evidence from a draft", async () => {
    const { data: rows } = await ownerA.client.from("evidence_documents").select("id, storage_path").eq("batch_id", coffeeLot).limit(1);
    const removed = await ownerA.client.from("evidence_documents").delete().eq("id", rows[0].id).select("id");
    assert.equal(removed.data?.length, 1, removed.error?.message);
    const file = await ownerA.client.storage.from(LOT_EVIDENCE_BUCKET).remove([rows[0].storage_path]);
    assert.equal(file.error, null);
    assert.equal(file.data.length, 1);
  });
});
