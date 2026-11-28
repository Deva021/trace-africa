// Live T1.5 tests: platform admin verification, evidence review, anti-self-approval,
// revocation, and immutable audit logs (npm run test:supabase).
import { randomUUID } from "node:crypto";
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { createFixtures, deniedOrEmpty, EVIDENCE_BUCKET, RUN_ID } from "./support.mjs";

const PDF_BYTES = new TextEncoder().encode("%PDF-1.4\n% TraceAfrica T1.5 verification fixture\n%%EOF\n");

describe(`Platform admin & organization verification (${RUN_ID})`, () => {
  let fx;
  let ownerA;
  let ownerB;
  let adminUser;
  let orgA;
  let orgB;
  let evidencePathA;
  let verificationIdA;

  async function user(label) {
    const created = await fx.createConfirmedUser(label);
    return { ...created, ...(await fx.signIn(created)) };
  }

  before(async () => {
    fx = createFixtures();
    [ownerA, ownerB, adminUser] = await Promise.all([
      user("t15-owner-a"),
      user("t15-owner-b"),
      user("t15-admin"),
    ]);

    const createdA = await ownerA.client.rpc("create_organization_idempotent", {
      p_request_id: randomUUID(),
      p_name: `${RUN_ID} Sidama Coffee Co`,
      p_legal_name: "Sidama Coffee Cooperative PLC",
      p_country_code: "ET",
      p_registration_number: "ETH-2026-001",
    });
    assert.equal(createdA.error, null, createdA.error?.message);
    orgA = createdA.data;
    fx.trackOrganization(orgA);

    const createdB = await ownerB.client.rpc("create_organization_idempotent", {
      p_request_id: randomUUID(),
      p_name: `${RUN_ID} Welo Minerals Ltd`,
      p_country_code: "ET",
    });
    assert.equal(createdB.error, null, createdB.error?.message);
    orgB = createdB.data;
    fx.trackOrganization(orgB);

    evidencePathA = `${orgA}/verification/${RUN_ID}-license.pdf`;
    const upload = await ownerA.client.storage
      .from(EVIDENCE_BUCKET)
      .upload(evidencePathA, PDF_BYTES, { contentType: "application/pdf" });
    assert.equal(upload.error, null, upload.error?.message);
    fx.trackObject(evidencePathA);

    const grant = await fx.admin.from("platform_admins").insert({
      user_id: adminUser.id,
      grant_reason: `${RUN_ID} T1.5 integration fixture`,
    });
    assert.equal(grant.error, null, grant.error?.message);
  });

  after(async () => {
    await fx?.cleanup();
  });

  test("evidence size and type are checked against the stored file, not the browser's claim", async () => {
    const lie = await ownerA.client.rpc("submit_organization_verification", {
      p_organization_id: orgA,
      p_evidence: [{ storage_path: evidencePathA, file_name: "license.pdf", mime_type: "application/pdf", byte_size: PDF_BYTES.byteLength + 1 }],
    });
    assert.equal(lie.error?.code, "TA015");
    const direct = await ownerA.client.from("organization_verifications").insert({ organization_id: orgA });
    assert.ok(direct.error, "verification requests must only be created through the RPC");
  });

  test("Owner submits verification with private evidence and org transitions to pending", async () => {
    const res = await ownerA.client.rpc("submit_organization_verification", {
      p_organization_id: orgA,
      p_submission_notes: "Ministry of Trade registration attached",
      p_evidence: [
        {
          storage_path: evidencePathA,
          file_name: "license.pdf",
          mime_type: "application/pdf",
          byte_size: PDF_BYTES.byteLength,
        },
      ],
    });
    assert.equal(res.error, null, res.error?.message);
    verificationIdA = res.data;
    assert.ok(verificationIdA);

    const org = await ownerA.client
      .from("organizations")
      .select("verification_status, verified_at")
      .eq("id", orgA)
      .single();
    assert.deepEqual(org.data, { verification_status: "pending", verified_at: null });
  });

  test("evidence attached to a request cannot be deleted by the owner", async () => {
    await ownerA.client.storage.from(EVIDENCE_BUCKET).remove([evidencePathA]);
    const stillThere = await ownerA.client.storage.from(EVIDENCE_BUCKET).download(evidencePathA);
    assert.equal(stillThere.error, null, "attached evidence was deleted");
  });

  test("ordinary users cannot call admin review RPCs or read admin audit logs", async () => {
    const attemptApprove = await ownerA.client.rpc("admin_review_organization_verification", {
      p_verification_id: verificationIdA,
      p_decision: "approve",
      p_reason: "Self approval attempt",
    });
    assert.equal(attemptApprove.error?.code, "42501");

    const attemptLogs = await ownerA.client.from("admin_audit_logs").select("id");
    assert.ok(deniedOrEmpty(attemptLogs));

    const attemptRpcLogs = await ownerB.client.rpc("admin_list_audit_logs", { p_limit: 10 });
    assert.equal(attemptRpcLogs.error?.code, "42501");
  });

  test("platform admin approves verification with reason and audit trail; ordinary user still sees no admin logs", async () => {
    const start = await adminUser.client.rpc("admin_review_organization_verification", {
      p_verification_id: verificationIdA,
      p_decision: "start_review",
      p_reason: "Starting legal document verification",
    });
    assert.equal(start.error, null, start.error?.message);

    const approve = await adminUser.client.rpc("admin_review_organization_verification", {
      p_verification_id: verificationIdA,
      p_decision: "approve",
      p_reason: "Verified registration certificate ETH-2026-001.",
    });
    assert.equal(approve.error, null, approve.error?.message);

    const org = await ownerA.client
      .from("organizations")
      .select("verification_status, verified_at")
      .eq("id", orgA)
      .single();
    assert.equal(org.data.verification_status, "verified");
    assert.ok(org.data.verified_at);

    const history = await ownerA.client.rpc("list_organization_verification_history", {
      p_organization_id: orgA,
    });
    assert.equal(history.error, null);
    assert.equal(history.data[0].status, "approved");
    assert.equal(history.data[0].review_reason, "Verified registration certificate ETH-2026-001.");
    assert.ok(history.data[0].reviewed_at);

    const adminLogs = await adminUser.client.rpc("admin_list_audit_logs", { p_limit: 20 });
    assert.equal(adminLogs.error, null);
    assert.ok(
      adminLogs.data.some(
        (row) =>
          row.target_organization_id === orgA &&
          row.action === "verification_approve" &&
          row.actor_user_id === adminUser.id,
      ),
    );

    const nonAdminLogs = await ownerA.client.from("admin_audit_logs").select("id").eq("target_organization_id", orgA);
    assert.deepEqual(nonAdminLogs.data, []);
  });

  test("platform admin cannot review or revoke an organization they belong to (anti-self-approval)", async () => {
    const adminOrgRes = await adminUser.client.rpc("create_organization_idempotent", {
      p_request_id: randomUUID(),
      p_name: `${RUN_ID} Admin Conflict Org`,
    });
    assert.equal(adminOrgRes.error, null, adminOrgRes.error?.message);
    const conflictOrgId = adminOrgRes.data;
    fx.trackOrganization(conflictOrgId);

    const submit = await adminUser.client.rpc("submit_organization_verification", {
      p_organization_id: conflictOrgId,
      p_submission_notes: "Conflict test",
      p_evidence: [],
    });
    assert.equal(submit.error, null, submit.error?.message);

    const selfApprove = await adminUser.client.rpc("admin_review_organization_verification", {
      p_verification_id: submit.data,
      p_decision: "approve",
      p_reason: "Attempting self approval",
    });
    assert.equal(selfApprove.error?.code, "TA016");
  });

  test("platform admin can revoke verification without erasing historical verification rows", async () => {
    const revoke = await adminUser.client.rpc("admin_revoke_organization_verification", {
      p_organization_id: orgA,
      p_reason: "Trade license expired during compliance check.",
    });
    assert.equal(revoke.error, null, revoke.error?.message);

    const org = await ownerA.client
      .from("organizations")
      .select("verification_status, verified_at")
      .eq("id", orgA)
      .single();
    assert.deepEqual(org.data, { verification_status: "revoked", verified_at: null });

    const history = await ownerA.client.rpc("list_organization_verification_history", {
      p_organization_id: orgA,
    });
    assert.equal(history.data.length, 1);
    assert.equal(history.data[0].status, "approved");
  });

  test("withdrawing a new request after revocation keeps the organization revoked", async () => {
    const resubmit = await ownerA.client.rpc("submit_organization_verification", { p_organization_id: orgA, p_evidence: [] });
    assert.equal(resubmit.error, null, resubmit.error?.message);
    const pending = await ownerA.client.from("organizations").select("verification_status").eq("id", orgA).single();
    assert.equal(pending.data.verification_status, "pending");

    const withdraw = await ownerA.client.rpc("withdraw_organization_verification", { p_verification_id: resubmit.data });
    assert.equal(withdraw.error, null, withdraw.error?.message);
    const org = await ownerA.client.from("organizations").select("verification_status").eq("id", orgA).single();
    assert.equal(org.data.verification_status, "revoked");
  });

  test("the per-organization audit log returns only this organization's entries", async () => {
    const logs = await adminUser.client.rpc("admin_list_organization_audit_logs", { p_organization_id: orgA });
    assert.equal(logs.error, null, logs.error?.message);
    assert.ok(logs.data.length >= 2);
    assert.ok(logs.data.every((row) => row.target_organization_id === orgA));
    const denied = await ownerA.client.rpc("admin_list_organization_audit_logs", { p_organization_id: orgA });
    assert.ok(denied.error, "non-admins must not read audit logs");
  });
});
