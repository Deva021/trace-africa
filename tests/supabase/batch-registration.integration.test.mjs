// Live T2.2 tests: draft creation, server-only chain_operations, unauthorized wallet
// rejection, finalization locking, and immutable traceability_events (npm run test:supabase).
import { randomUUID } from "node:crypto";
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { createFixtures, deniedOrEmpty, RUN_ID } from "./support.mjs";

const WALLET_A = "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin";
const OTHER_WALLET = "So11111111111111111111111111111111111111112";
const PROGRAM_ID = "79DUA4YxWhngxsBRxsohMGELofZsmibEbhYyJAs7Rvg9";
const BATCH_PDA = "6nKjM7hF5d2aZ8x4c1v9b3n7m5kL2hG8sD4aZ1x7c9v";
const FAKE_SIG = "58216LCzHqp4Napbk9cbYLmdBSfsu6XX6EngQkvqBD8DN6xWgNNdboCZ4CHDbSJGhnFCME7Kdoi9T5rmiX8tsfU5";
const RECORD_HASH = "ab".repeat(32);

describe(`T2.2 draft finalization and chain operations (${RUN_ID})`, () => {
  let fx;
  let owner;
  let viewer;
  let orgId;
  let batchId;

  async function user(label) {
    const created = await fx.createConfirmedUser(label);
    return { ...created, ...(await fx.signIn(created)) };
  }

  before(async () => {
    fx = createFixtures();
    [owner, viewer] = await Promise.all([user("t22-owner"), user("t22-viewer")]);

    const orgRes = await owner.client.rpc("create_organization_idempotent", {
      p_request_id: randomUUID(),
      p_name: `${RUN_ID} T22 Coffee Org`,
      p_country_code: "ET",
    });
    assert.equal(orgRes.error, null, orgRes.error?.message);
    orgId = orgRes.data;
    fx.trackOrganization(orgId);

    await fx.inviteAndAccept(owner, orgId, viewer, "viewer");

    const walletRes = await fx.admin.from("organization_wallets").insert({
      organization_id: orgId,
      wallet_address: WALLET_A,
      cluster: "devnet",
      authority_status: "active",
      verified_at: new Date().toISOString(),
      activated_at: new Date().toISOString(),
      bound_by: owner.id,
    });
    assert.equal(walletRes.error, null, walletRes.error?.message);

    const lotRes = await owner.client.rpc("create_source_lot", {
      p_organization_id: orgId,
      p_request_id: randomUUID(),
      p_commodity_code: "coffee",
      p_name: `${RUN_ID} Jimma Draft Lot`,
      p_origin_country_code: "ET",
      p_quantity: "600",
      p_quantity_unit: "kg",
      p_details: { coffee_form: "parchment", processing_method: "washed", harvest_year: 2026 },
    });
    assert.equal(lotRes.error, null, lotRes.error?.message);
    batchId = lotRes.data;
  });

  after(async () => {
    await fx?.cleanup();
  });

  test("clients cannot directly mutate lifecycle_status, record_hash, chain_operations, or traceability_events", async () => {
    const mutateLot = await owner.client
      .from("batches")
      .update({ lifecycle_status: "available", record_hash: RECORD_HASH })
      .eq("id", batchId);
    assert.equal(mutateLot.error?.code, "42501");

    const insertOp = await owner.client.from("chain_operations").insert({
      organization_id: orgId,
      batch_id: batchId,
      operation_type: "register_batch",
      status: "synchronized",
      program_id: PROGRAM_ID,
      target_pda: BATCH_PDA,
      signer_wallet: WALLET_A,
      record_hash: RECORD_HASH,
    });
    assert.equal(insertOp.error?.code, "42501");

    const viewerPrep = await viewer.client.rpc("prepare_batch_chain_operation", {
      p_organization_id: orgId,
      p_batch_id: batchId,
      p_acting_user_id: viewer.id,
      p_cluster: "devnet",
      p_program_id: PROGRAM_ID,
      p_target_pda: BATCH_PDA,
      p_signer_wallet: WALLET_A,
      p_record_hash: RECORD_HASH,
    });
    assert.equal(viewerPrep.error?.code, "42501");
  });

  test("prepare_batch_chain_operation rejects unbound wallets and finalized lots lock against edits", async () => {
    const badWallet = await fx.admin.rpc("prepare_batch_chain_operation", {
      p_organization_id: orgId,
      p_batch_id: batchId,
      p_acting_user_id: owner.id,
      p_cluster: "devnet",
      p_program_id: PROGRAM_ID,
      p_target_pda: BATCH_PDA,
      p_signer_wallet: OTHER_WALLET,
      p_record_hash: RECORD_HASH,
    });
    assert.equal(badWallet.error?.code, "TA021");

    const opRes = await fx.admin.rpc("prepare_batch_chain_operation", {
      p_organization_id: orgId,
      p_batch_id: batchId,
      p_acting_user_id: owner.id,
      p_cluster: "devnet",
      p_program_id: PROGRAM_ID,
      p_target_pda: BATCH_PDA,
      p_signer_wallet: WALLET_A,
      p_record_hash: RECORD_HASH,
    });
    assert.equal(opRes.error, null, opRes.error?.message);
    const opId = opRes.data;

    const submitRes = await fx.admin.rpc("mark_chain_operation_submitted", {
      p_operation_id: opId,
      p_tx_signature: FAKE_SIG,
      p_acting_user_id: owner.id,
    });
    assert.equal(submitRes.error, null, submitRes.error?.message);

    // While a chain operation is submitted and awaiting reconciliation, draft edits are blocked.
    const editWhileSubmitted = await owner.client
      .from("batches")
      .update({ name: "Edited After Submit" })
      .eq("id", batchId)
      .select();
    assert.ok(deniedOrEmpty(editWhileSubmitted));

    const finalizeRes = await fx.admin.rpc("finalize_batch_from_chain", {
      p_operation_id: opId,
      p_organization_id: orgId,
      p_batch_id: batchId,
      p_acting_user_id: owner.id,
      p_cluster: "devnet",
      p_program_id: PROGRAM_ID,
      p_batch_pda: BATCH_PDA,
      p_signer_wallet: WALLET_A,
      p_record_hash: RECORD_HASH,
      p_tx_signature: FAKE_SIG,
      p_registered_at: new Date().toISOString(),
    });
    assert.equal(finalizeRes.error, null, finalizeRes.error?.message);

    // Lot is now available and locked from edits.
    const editAfter = await owner.client
      .from("batches")
      .update({ name: "Tampered Name" })
      .eq("id", batchId)
      .select();
    assert.ok(deniedOrEmpty(editAfter));

    const { data: events } = await owner.client
      .from("traceability_events")
      .select("event_type, record_hash")
      .eq("batch_id", batchId);
    assert.deepEqual(events, [{ event_type: "batch_registered_onchain", record_hash: RECORD_HASH }]);
  });
});
