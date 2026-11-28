// Live multi-tenant RLS and storage tests against the shared project (npm run test:supabase).
// Every assertion uses a publishable-key client signed in as a normal user.
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { createFixtures, deniedOrEmpty, EVIDENCE_BUCKET, RUN_ID } from "./support.mjs";

const PDF_BYTES = new TextEncoder().encode("%PDF-1.4\n% TraceAfrica RLS test fixture\n%%EOF\n");
const WALLET_A = "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin";
const OTHER_WALLET = "So11111111111111111111111111111111111111112";

describe(`Multi-tenant RLS and evidence storage (${RUN_ID})`, () => {
  let fx;
  let alice; // Owner of Org A
  let bob; // Owner of Org B
  let carol; // Viewer of Org A
  let dave; // platform admin fixture
  let orgA;
  let orgB;
  let evidenceA;
  let evidenceB;

  before(async () => {
    fx = createFixtures();
    const [a, b, c, d] = await Promise.all(["alice", "bob", "carol", "dave"].map((label) => fx.createConfirmedUser(label)));
    alice = { ...a, ...(await fx.signIn(a)) };
    bob = { ...b, ...(await fx.signIn(b)) };
    carol = { ...c, ...(await fx.signIn(c)) };
    dave = { ...d, ...(await fx.signIn(d)) };

    // Organizations are created by their owners through the public RPC (not the admin client).
    const createdA = await alice.client.rpc("create_organization", { p_name: `${RUN_ID} Org A`, p_country_code: "et" });
    assert.equal(createdA.error, null, `create_organization A: ${createdA.error?.message}`);
    orgA = createdA.data;
    fx.trackOrganization(orgA);
    const createdB = await bob.client.rpc("create_organization", { p_name: `${RUN_ID} Org B` });
    assert.equal(createdB.error, null, `create_organization B: ${createdB.error?.message}`);
    orgB = createdB.data;
    fx.trackOrganization(orgB);

    // T1.4: Owners can no longer insert memberships directly; Carol joins Org A as a
    // Viewer by accepting an invitation with her own session.
    await fx.inviteAndAccept(alice, orgA, carol, "viewer");

    // Owners upload evidence through Storage RLS.
    evidenceA = `${orgA}/verification/${RUN_ID}-a.pdf`;
    evidenceB = `${orgB}/verification/${RUN_ID}-b.pdf`;
    for (const [owner, path] of [[alice, evidenceA], [bob, evidenceB]]) {
      const upload = await owner.client.storage.from(EVIDENCE_BUCKET).upload(path, PDF_BYTES, { contentType: "application/pdf" });
      assert.equal(upload.error, null, `owner upload ${path}: ${upload.error?.message}`);
      fx.trackObject(path);
    }

    // Rows no client may write: seed with the admin client.
    const wallet = await fx.admin.from("organization_wallets").insert({
      organization_id: orgA,
      wallet_address: WALLET_A,
      authority_status: "active",
      verified_at: new Date().toISOString(),
      activated_at: new Date().toISOString(),
    });
    assert.equal(wallet.error, null, `seed wallet: ${wallet.error?.message}`);
    const grant = await fx.admin.from("platform_admins").insert({ user_id: dave.id, grant_reason: `${RUN_ID} automated RLS test fixture` });
    assert.equal(grant.error, null, `seed platform admin: ${grant.error?.message}`);
  });

  after(async () => {
    await fx?.cleanup();
  });

  test("new organizations start unverified with the creator as sole Owner", async () => {
    const { data, error } = await alice.client.from("organizations").select("verification_status, lifecycle_status, country_code").eq("id", orgA).single();
    assert.equal(error, null);
    assert.deepEqual(data, { verification_status: "unverified", lifecycle_status: "active", country_code: "ET" });
    const members = await alice.client.from("organization_members").select("user_id, role").eq("organization_id", orgA).order("role");
    assert.deepEqual(members.data, [
      { user_id: alice.id, role: "owner" },
      { user_id: carol.id, role: "viewer" },
    ]);
  });

  test("member A reads Organization A but not Organization B", async () => {
    const own = await alice.client.from("organizations").select("id").eq("id", orgA);
    assert.deepEqual(own.data, [{ id: orgA }]);
    const other = await alice.client.from("organizations").select("id").eq("id", orgB);
    assert.deepEqual(other.data, []);
    for (const table of ["organization_members", "organization_wallets", "organization_verifications"]) {
      const rows = await alice.client.from(table).select("organization_id").eq("organization_id", orgB);
      assert.deepEqual(rows.data, [], `alice read ${table} of Org B`);
    }
  });

  test("member B cannot read Organization A private records", async () => {
    const org = await bob.client.from("organizations").select("id").eq("id", orgA);
    assert.deepEqual(org.data, []);
    for (const table of ["organization_members", "organization_wallets", "organization_verifications"]) {
      const rows = await bob.client.from(table).select("organization_id").eq("organization_id", orgA);
      assert.deepEqual(rows.data, [], `bob read ${table} of Org A`);
    }
    const profile = await bob.client.from("profiles").select("id").eq("id", alice.id);
    assert.deepEqual(profile.data, [], "bob read alice's profile");
  });

  test("anonymous users cannot read private organization data", async () => {
    const anon = fx.anonClient();
    assert.ok(deniedOrEmpty(await anon.from("organizations").select("id").eq("id", orgA)));
    assert.ok(deniedOrEmpty(await anon.from("organization_members").select("id").eq("organization_id", orgA)));
  });

  test("a Viewer cannot perform privileged writes", async () => {
    const rename = await carol.client.from("organizations").update({ name: "viewer edit" }).eq("id", orgA).select();
    assert.ok(deniedOrEmpty(rename), "viewer renamed the organization");
    const addMember = await carol.client.from("organization_members").insert({ organization_id: orgA, user_id: bob.id, role: "owner" });
    assert.ok(addMember.error, "viewer added a member");
    const submit = await carol.client.from("organization_verifications").insert({ organization_id: orgA });
    assert.ok(submit.error, "viewer submitted a verification request");

    const name = await alice.client.from("organizations").select("name").eq("id", orgA).single();
    assert.equal(name.data.name, `${RUN_ID} Org A`);
  });

  test("a normal member cannot promote themselves to Owner", async () => {
    const promote = await carol.client.from("organization_members").update({ role: "owner" }).eq("user_id", carol.id).eq("organization_id", orgA).select();
    assert.ok(deniedOrEmpty(promote), "viewer changed own role");
    const role = await carol.client.from("organization_members").select("role").eq("user_id", carol.id).eq("organization_id", orgA).single();
    assert.equal(role.data.role, "viewer");
  });

  test("an Owner cannot alter platform-controlled fields or remove the last Owner", async () => {
    const verify = await alice.client.from("organizations").update({ verification_status: "verified", verified_at: new Date().toISOString() }).eq("id", orgA);
    assert.equal(verify.error?.code, "42501", "owner self-verified the organization");
    const suspend = await alice.client.from("organizations").update({ lifecycle_status: "closed" }).eq("id", orgA);
    assert.equal(suspend.error?.code, "42501");
    const demote = await alice.client.from("organization_members").update({ role: "viewer" }).eq("user_id", alice.id).eq("organization_id", orgA);
    assert.ok(demote.error, "the last owner could demote themselves");
  });

  test("an Owner cannot add a member without the member's acceptance", async () => {
    const direct = await alice.client.from("organization_members").insert({ organization_id: orgA, user_id: bob.id, role: "viewer" });
    assert.equal(direct.error?.code, "42501", "owner inserted a membership directly");
    const rows = await alice.client.from("organization_members").select("user_id").eq("organization_id", orgA).eq("user_id", bob.id);
    assert.deepEqual(rows.data, []);
  });

  test("a user cannot create a membership in another organization", async () => {
    const intrude = await alice.client.from("organization_members").insert({ organization_id: orgB, user_id: alice.id, role: "owner" });
    assert.ok(intrude.error, "alice joined Org B");
    const sneak = await alice.client.from("organization_members").insert({ organization_id: orgB, user_id: alice.id, role: "viewer", status: "active" });
    assert.ok(sneak.error);
    const rows = await bob.client.from("organization_members").select("user_id").eq("organization_id", orgB);
    assert.deepEqual(rows.data, [{ user_id: bob.id }]);
  });

  test("a normal user cannot assign platform-admin privileges", async () => {
    const selfGrant = await alice.client.from("platform_admins").insert({ user_id: alice.id, grant_reason: "self-grant attempt" });
    assert.ok(selfGrant.error, "alice made herself a platform admin");
    const adminGrant = await dave.client.from("platform_admins").insert({ user_id: alice.id, grant_reason: "client-side grant attempt" });
    assert.ok(adminGrant.error, "an admin granted admin through a client session");
    const visible = await alice.client.from("platform_admins").select("user_id");
    assert.deepEqual(visible.data, [], "non-admin can see the admin list");
  });

  test("organization authority wallets cannot be changed by clients", async () => {
    for (const actor of [alice, carol, bob]) {
      const update = await actor.client.from("organization_wallets").update({ wallet_address: OTHER_WALLET }).eq("organization_id", orgA);
      assert.ok(update.error, "client updated a wallet");
      const insert = await actor.client.from("organization_wallets").insert({ organization_id: orgA, wallet_address: OTHER_WALLET });
      assert.ok(insert.error, "client inserted a wallet");
    }
    const wallet = await alice.client.from("organization_wallets").select("wallet_address, authority_status").eq("organization_id", orgA);
    assert.deepEqual(wallet.data, [{ wallet_address: WALLET_A, authority_status: "active" }]);
  });

  test("owners submit verification requests only through the RPC and cannot approve them", async () => {
    // Direct inserts would skip the RPC's checks (active org, not yet verified, pending status).
    const direct = await alice.client.from("organization_verifications").insert({ organization_id: orgA, submission_notes: `${RUN_ID} direct` });
    assert.ok(direct.error, "owner inserted a verification request directly");
    const submitted = await alice.client.rpc("submit_organization_verification", { p_organization_id: orgA, p_submission_notes: `${RUN_ID} evidence`, p_evidence: [] });
    assert.equal(submitted.error, null, submitted.error?.message);
    const submit = await alice.client.from("organization_verifications").select("status, submitted_by").eq("id", submitted.data).single();
    assert.deepEqual(submit.data, { status: "submitted", submitted_by: alice.id });
    const approve = await alice.client.from("organization_verifications").update({ status: "approved", reviewed_at: new Date().toISOString(), review_reason: "self" }).eq("organization_id", orgA);
    assert.equal(approve.error?.code, "42501", "owner approved own verification");
    const preApproved = await bob.client.from("organization_verifications").insert({ organization_id: orgB, status: "approved" });
    assert.ok(preApproved.error, "owner inserted an approved verification");
  });

  test("cross-tenant private evidence access is denied", async () => {
    const download = await bob.client.storage.from(EVIDENCE_BUCKET).download(evidenceA);
    assert.ok(download.error, "bob downloaded Org A evidence");
    const signed = await bob.client.storage.from(EVIDENCE_BUCKET).createSignedUrl(evidenceA, 60);
    assert.ok(signed.error, "bob created a signed URL for Org A evidence");
    const listing = await bob.client.storage.from(EVIDENCE_BUCKET).list(`${orgA}/verification`);
    assert.ok(deniedOrEmpty(listing), "bob listed Org A evidence");
    const plant = await bob.client.storage.from(EVIDENCE_BUCKET).upload(`${orgA}/verification/${RUN_ID}-planted.pdf`, PDF_BYTES, { contentType: "application/pdf" });
    if (!plant.error) fx.trackObject(`${orgA}/verification/${RUN_ID}-planted.pdf`);
    assert.ok(plant.error, "bob uploaded into Org A's evidence");
    const viewer = await carol.client.storage.from(EVIDENCE_BUCKET).download(evidenceA);
    assert.ok(viewer.error, "a Viewer downloaded private evidence");
  });

  test("anonymous private evidence access is denied", async () => {
    const anon = fx.anonClient();
    const download = await anon.storage.from(EVIDENCE_BUCKET).download(evidenceA);
    assert.ok(download.error, "anon downloaded evidence");
    const { data } = anon.storage.from(EVIDENCE_BUCKET).getPublicUrl(evidenceA);
    const response = await fetch(data.publicUrl);
    assert.notEqual(response.status, 200, "evidence is reachable through a public URL");
  });

  test("evidence uploads are constrained to the organization verification folder", async () => {
    const outside = await alice.client.storage.from(EVIDENCE_BUCKET).upload(`${orgA}/other/${RUN_ID}.pdf`, PDF_BYTES, { contentType: "application/pdf" });
    if (!outside.error) fx.trackObject(`${orgA}/other/${RUN_ID}.pdf`);
    assert.ok(outside.error, "upload outside verification/ succeeded");
    const wrongType = await alice.client.storage.from(EVIDENCE_BUCKET).upload(`${orgA}/verification/${RUN_ID}.html`, new TextEncoder().encode("<script>"), { contentType: "text/html" });
    if (!wrongType.error) fx.trackObject(`${orgA}/verification/${RUN_ID}.html`);
    assert.ok(wrongType.error, "disallowed content type accepted");
  });

  test("owners and platform admins can read evidence through authorized access", async () => {
    const own = await alice.client.storage.from(EVIDENCE_BUCKET).download(evidenceA);
    assert.equal(own.error, null, own.error?.message);
    const signed = await alice.client.storage.from(EVIDENCE_BUCKET).createSignedUrl(evidenceA, 60);
    assert.equal(signed.error, null);
    assert.equal((await fetch(signed.data.signedUrl)).status, 200);

    const adminRead = await dave.client.storage.from(EVIDENCE_BUCKET).download(evidenceB);
    assert.equal(adminRead.error, null, "platform admin could not review evidence");
    const adminOrgs = await dave.client.from("organizations").select("id").in("id", [orgA, orgB]);
    assert.equal(adminOrgs.data?.length, 2, "platform admin could not read organizations for review");
  });
});
