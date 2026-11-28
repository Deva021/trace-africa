// Live T1.4 tests: organization onboarding, invitations, membership administration
// and tenant isolation (npm run test:supabase). Every security assertion runs through
// a publishable-key client signed in as a normal user, so RLS and the RPCs' own
// checks are what is tested. The secret key is used only to create/delete fixture
// users and to back-date one invitation's expiry (clients cannot write expiry).
import { randomUUID } from "node:crypto";
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { createFixtures, deniedOrEmpty, RUN_ID } from "./support.mjs";

describe(`Organization onboarding and invitations (${RUN_ID})`, () => {
  let fx;
  let owner; // Owner of Org A, later also Viewer of Org B
  let otherOwner; // Owner of Org B
  let editor; // invited Editor of Org A
  let viewer; // invited Viewer of Org A
  let outsider; // never invited anywhere
  let orgA;
  let orgB;

  // Unverified-email acceptance (TA006) is covered by the SQL scenario harness: a
  // live session for an unconfirmed account cannot be created without confirming it.
  async function user(label) {
    const created = await fx.createConfirmedUser(label);
    return { ...created, ...(await fx.signIn(created)) };
  }

  async function invite(actor, organizationId, email, role, confirmOwner = false) {
    return actor.client.rpc("create_organization_invitation", {
      p_organization_id: organizationId,
      p_email: email,
      p_role: role,
      p_confirm_owner: confirmOwner,
    });
  }

  async function activeRole(client, organizationId, userId) {
    const { data } = await client
      .from("organization_members")
      .select("role")
      .eq("organization_id", organizationId)
      .eq("user_id", userId)
      .eq("status", "active")
      .maybeSingle();
    return data?.role ?? null;
  }

  before(async () => {
    fx = createFixtures();
    [owner, otherOwner, editor, viewer, outsider] = await Promise.all(
      ["org-owner", "org-other-owner", "org-editor", "org-viewer", "org-outsider"].map((label) => user(label)),
    );

    const a = await owner.client.rpc("create_organization_idempotent", { p_request_id: randomUUID(), p_name: `${RUN_ID} T14 Org A`, p_country_code: "ke" });
    assert.equal(a.error, null, a.error?.message);
    orgA = a.data;
    fx.trackOrganization(orgA);
    const b = await otherOwner.client.rpc("create_organization_idempotent", { p_request_id: randomUUID(), p_name: `${RUN_ID} T14 Org B` });
    assert.equal(b.error, null, b.error?.message);
    orgB = b.data;
    fx.trackOrganization(orgB);
  });

  after(async () => {
    await fx?.cleanup();
  });

  // ---------------------------------------------------------------- creation
  test("authenticated user creates an unverified organization and becomes its active Owner", async () => {
    const { data, error } = await owner.client.from("organizations").select("name, verification_status, lifecycle_status, country_code, created_by").eq("id", orgA).single();
    assert.equal(error, null);
    assert.deepEqual(data, { name: `${RUN_ID} T14 Org A`, verification_status: "unverified", lifecycle_status: "active", country_code: "KE", created_by: owner.id });
    assert.equal(await activeRole(owner.client, orgA, owner.id), "owner");
  });

  test("anonymous users cannot create organizations", async () => {
    const anon = fx.anonClient();
    const result = await anon.rpc("create_organization_idempotent", { p_request_id: randomUUID(), p_name: `${RUN_ID} anon` });
    assert.ok(result.error, "anonymous creation succeeded");
    const legacy = await anon.rpc("create_organization", { p_name: `${RUN_ID} anon` });
    assert.ok(legacy.error);
  });

  test("the initial Owner identity and verification state cannot be forged", async () => {
    const forged = await owner.client.from("organizations").insert({ name: `${RUN_ID} forged`, created_by: otherOwner.id, verification_status: "verified" });
    assert.ok(forged.error, "direct organization insert succeeded");
    const extra = await owner.client.rpc("create_organization_idempotent", {
      p_request_id: randomUUID(),
      p_name: `${RUN_ID} extra args`,
      p_user_id: otherOwner.id,
      p_verification_status: "verified",
    });
    assert.ok(extra.error, "RPC accepted client-supplied identity or status arguments");
  });

  test("invalid organization data is rejected", async () => {
    for (const args of [{ p_name: "x" }, { p_name: `${RUN_ID} bad country`, p_country_code: "ETH" }, { p_name: " " }]) {
      const result = await owner.client.rpc("create_organization_idempotent", { p_request_id: randomUUID(), ...args });
      assert.equal(result.error?.code, "23514", JSON.stringify(args));
    }
  });

  test("a duplicate submission returns the same organization instead of a second one", async () => {
    const requestId = randomUUID();
    const name = `${RUN_ID} double submit`;
    const [first, second] = await Promise.all([
      outsider.client.rpc("create_organization_idempotent", { p_request_id: requestId, p_name: name }),
      outsider.client.rpc("create_organization_idempotent", { p_request_id: requestId, p_name: name }),
    ]);
    assert.equal(first.error, null, first.error?.message);
    assert.equal(second.error, null, second.error?.message);
    fx.trackOrganization(first.data);
    assert.equal(first.data, second.data);
    const retry = await outsider.client.rpc("create_organization_idempotent", { p_request_id: requestId, p_name: name });
    assert.equal(retry.data, first.data);
    const { data } = await outsider.client.from("organizations").select("id").eq("name", name);
    assert.equal(data.length, 1);
  });

  // ---------------------------------------------------------------- invitations
  test("an Owner invites an Editor and a Viewer; invitees join only after accepting", async () => {
    const editorInvite = await invite(owner, orgA, editor.email.toUpperCase(), "editor");
    assert.equal(editorInvite.error, null, editorInvite.error?.message);
    const viewerInvite = await invite(owner, orgA, viewer.email, "viewer");
    assert.equal(viewerInvite.error, null, viewerInvite.error?.message);
    const editorToken = editorInvite.data[0].invitation_token;
    assert.match(editorToken, /^[A-Za-z0-9_-]{43}$/);

    // Not a member yet.
    assert.equal(await activeRole(owner.client, orgA, editor.id), null);
    assert.deepEqual((await editor.client.from("organizations").select("id").eq("id", orgA)).data, []);

    const preview = await editor.client.rpc("preview_organization_invitation", { p_token: editorToken });
    assert.equal(preview.error, null);
    assert.deepEqual(
      { status: preview.data[0].invitation_status, role: preview.data[0].invited_role, name: preview.data[0].organization_name },
      { status: "pending", role: "editor", name: `${RUN_ID} T14 Org A` },
    );

    const accepted = await editor.client.rpc("accept_organization_invitation", { p_token: editorToken });
    assert.equal(accepted.error, null, accepted.error?.message);
    assert.equal(accepted.data, orgA);
    assert.equal(await activeRole(editor.client, orgA, editor.id), "editor");

    const viewerAccepted = await viewer.client.rpc("accept_organization_invitation", { p_token: viewerInvite.data[0].invitation_token });
    assert.equal(viewerAccepted.error, null, viewerAccepted.error?.message);
    assert.equal(await activeRole(viewer.client, orgA, viewer.id), "viewer");
  });

  test("an accepted invitation cannot be replayed, including concurrently", async () => {
    const invited = await invite(otherOwner, orgB, owner.email, "viewer");
    assert.equal(invited.error, null, invited.error?.message);
    const token = invited.data[0].invitation_token;
    const [first, second] = await Promise.all([
      owner.client.rpc("accept_organization_invitation", { p_token: token }),
      owner.client.rpc("accept_organization_invitation", { p_token: token }),
    ]);
    const codes = [first.error?.code ?? "ok", second.error?.code ?? "ok"].sort();
    assert.deepEqual(codes, ["TA004", "ok"], `unexpected concurrent results ${codes}`);
    const replay = await owner.client.rpc("accept_organization_invitation", { p_token: token });
    assert.equal(replay.error?.code, "TA004");
    const { data } = await otherOwner.client.from("organization_members").select("id").eq("organization_id", orgB).eq("user_id", owner.id);
    assert.equal(data.length, 1, "replay created a second membership");
  });

  test("the wrong account cannot accept or see the organization", async () => {
    const invited = await invite(owner, orgA, fx.email("not-registered-invitee"), "viewer");
    assert.equal(invited.error, null);
    const token = invited.data[0].invitation_token;

    const wrong = await outsider.client.rpc("accept_organization_invitation", { p_token: token });
    assert.equal(wrong.error?.code, "TA005");
    const preview = await outsider.client.rpc("preview_organization_invitation", { p_token: token });
    assert.equal(preview.data[0].invitation_status, "email_mismatch");
    assert.equal(preview.data[0].organization_name, null, "organization disclosed to the wrong account");
    assert.equal(await activeRole(owner.client, orgA, outsider.id), null);

    const forged = await outsider.client.rpc("accept_organization_invitation", { p_token: token, p_user_id: outsider.id, p_email: fx.email("not-registered-invitee") });
    assert.ok(forged.error, "RPC accepted a client-supplied identity");

    const unknown = await outsider.client.rpc("accept_organization_invitation", { p_token: "A".repeat(43) });
    assert.equal(unknown.error?.code, "TA001");
  });

  test("expired and revoked invitations do not create memberships", async () => {
    const expiring = await invite(owner, orgA, outsider.email, "viewer");
    assert.equal(expiring.error, null);
    const { data: row } = await fx.admin.from("organization_invitations").select("created_at").eq("id", expiring.data[0].invitation_id).single();
    const backdate = await fx.admin
      .from("organization_invitations")
      .update({ expires_at: new Date(Date.parse(row.created_at) + 1).toISOString() })
      .eq("id", expiring.data[0].invitation_id);
    assert.equal(backdate.error, null, backdate.error?.message);
    const expired = await outsider.client.rpc("accept_organization_invitation", { p_token: expiring.data[0].invitation_token });
    assert.equal(expired.error?.code, "TA002");

    const renewed = await invite(owner, orgA, outsider.email, "viewer");
    assert.equal(renewed.error, null, "owner could not issue a new invitation after expiry");
    const revoke = await owner.client.rpc("revoke_organization_invitation", { p_invitation_id: renewed.data[0].invitation_id });
    assert.equal(revoke.error, null, revoke.error?.message);
    const revoked = await outsider.client.rpc("accept_organization_invitation", { p_token: renewed.data[0].invitation_token });
    assert.equal(revoked.error?.code, "TA003");
    assert.equal(await activeRole(owner.client, orgA, outsider.id), null);

    const pending = await owner.client.from("organization_invitations").select("email, role, expires_at, revoked_at").eq("organization_id", orgA).eq("email", outsider.email);
    assert.equal(pending.data.length, 2, "owner cannot see invitation history");
    const tokenHash = await owner.client.from("organization_invitations").select("token_hash").eq("organization_id", orgA);
    assert.equal(tokenHash.error?.code, "42501", "token hashes are readable by clients");
  });

  test("Editors and Viewers cannot invite or manage members", async () => {
    for (const actor of [editor, viewer]) {
      const result = await invite(actor, orgA, fx.email("by-non-owner"), "viewer");
      assert.equal(result.error?.code, "42501", "non-owner issued an invitation");
      const changed = await actor.client.from("organization_members").update({ role: "owner" }).eq("organization_id", orgA).select();
      assert.ok(deniedOrEmpty(changed), "non-owner changed a membership");
      const suspended = await actor.client.from("organization_members").update({ status: "suspended" }).eq("organization_id", orgA).eq("user_id", owner.id).select();
      assert.ok(deniedOrEmpty(suspended), "non-owner suspended the owner");
      const invitations = await actor.client.from("organization_invitations").select("id").eq("organization_id", orgA);
      assert.ok(deniedOrEmpty(invitations), "non-owner read invitations");
    }
    assert.equal(await activeRole(owner.client, orgA, owner.id), "owner");
  });

  test("Owner invitations require explicit confirmation; self-invitations are refused", async () => {
    const unconfirmed = await invite(owner, orgA, fx.email("co-owner"), "owner");
    assert.equal(unconfirmed.error?.code, "TA009");
    const self = await invite(owner, orgA, owner.email, "viewer");
    assert.equal(self.error?.code, "TA010");
  });

  test("the last active Owner cannot be demoted or removed", async () => {
    const own = await owner.client.from("organization_members").select("id").eq("organization_id", orgA).eq("user_id", owner.id).single();
    const demote = await owner.client.from("organization_members").update({ role: "editor" }).eq("id", own.data.id);
    assert.equal(demote.error?.code, "P0001");
    const remove = await owner.client.from("organization_members").update({ status: "removed" }).eq("id", own.data.id);
    assert.equal(remove.error?.code, "P0001");
    assert.equal(await activeRole(owner.client, orgA, owner.id), "owner");
  });

  test("Organization A's Owner cannot manage Organization B", async () => {
    const result = await invite(owner, orgB, fx.email("cross-tenant"), "editor");
    // owner is only a Viewer in Org B (accepted earlier), which is not enough.
    assert.equal(result.error?.code, "42501");
    const update = await owner.client.from("organization_members").update({ role: "viewer" }).eq("organization_id", orgB).eq("user_id", otherOwner.id).select();
    assert.ok(deniedOrEmpty(update));
    const invitationsOfB = await otherOwner.client.from("organization_invitations").select("id").eq("organization_id", orgB).limit(1);
    const revoke = await owner.client.rpc("revoke_organization_invitation", { p_invitation_id: invitationsOfB.data[0].id });
    assert.equal(revoke.error?.code, "42501");
    const listForeign = await editor.client.rpc("list_organization_members", { p_organization_id: orgB });
    assert.deepEqual(listForeign.data, [], "member list leaked across tenants");
  });

  // ---------------------------------------------------------------- membership admin
  test("Owners suspend, reactivate and remove members; removed members need a new invitation", async () => {
    const membership = await owner.client.from("organization_members").select("id").eq("organization_id", orgA).eq("user_id", editor.id).eq("status", "active").single();
    const suspend = await owner.client.from("organization_members").update({ status: "suspended" }).eq("id", membership.data.id).select("status");
    assert.deepEqual(suspend.data, [{ status: "suspended" }]);
    assert.deepEqual((await editor.client.from("organizations").select("id").eq("id", orgA)).data, [], "suspended member still reads the organization");
    assert.deepEqual((await editor.client.rpc("list_organization_members", { p_organization_id: orgA })).data, []);

    const reactivate = await owner.client.from("organization_members").update({ status: "active" }).eq("id", membership.data.id).select("status");
    assert.deepEqual(reactivate.data, [{ status: "active" }]);
    assert.equal(await activeRole(editor.client, orgA, editor.id), "editor");

    const remove = await owner.client.from("organization_members").update({ status: "removed" }).eq("id", membership.data.id).select("status");
    assert.deepEqual(remove.data, [{ status: "removed" }]);
    const revive = await owner.client.from("organization_members").update({ status: "active" }).eq("id", membership.data.id);
    assert.equal(revive.error?.code, "P0001", "a removed membership was revived without consent");
    assert.equal(await activeRole(editor.client, orgA, editor.id), null);

    const identity = await owner.client.from("organization_members").update({ user_id: outsider.id }).eq("id", membership.data.id);
    assert.equal(identity.error?.code, "42501", "membership identity column was writable");

    await fx.inviteAndAccept(owner, orgA, editor, "editor");
    assert.equal(await activeRole(editor.client, orgA, editor.id), "editor");
  });

  test("member names are visible to co-members; emails only to Owners", async () => {
    const asOwner = await owner.client.rpc("list_organization_members", { p_organization_id: orgA });
    assert.equal(asOwner.error, null);
    assert.ok(asOwner.data.every((m) => typeof m.email === "string"), "owner cannot see member emails");
    const asViewer = await viewer.client.rpc("list_organization_members", { p_organization_id: orgA });
    assert.ok(asViewer.data.length >= 3);
    assert.deepEqual(asViewer.data.filter((m) => m.email !== null).map((m) => m.user_id), [viewer.id]);
    const outsiderView = await outsider.client.rpc("list_organization_members", { p_organization_id: orgA });
    assert.deepEqual(outsiderView.data, []);
    const profile = await viewer.client.from("profiles").select("id").eq("id", owner.id);
    assert.deepEqual(profile.data, [], "profiles became globally readable");
  });

  // ---------------------------------------------------------------- switcher / tenancy
  test("the switcher query returns exactly the user's active organizations", async () => {
    const { data, error } = await owner.client
      .from("organization_members")
      .select("role, organization:organizations (id, name, verification_status)")
      .eq("user_id", owner.id)
      .eq("status", "active");
    assert.equal(error, null);
    const mine = data.map((m) => [m.organization.id, m.role]).sort();
    assert.deepEqual(mine, [[orgA, "owner"], [orgB, "viewer"]].sort());
    assert.ok(data.every((m) => m.organization.verification_status === "unverified"));

    const outsiderOrgs = await outsider.client.from("organizations").select("id").in("id", [orgA, orgB]);
    assert.deepEqual(outsiderOrgs.data, [], "outsider can see private organizations");
  });

  test("an unauthorized organization id grants nothing (route guard query)", async () => {
    // requireOrganizationRole() runs this exact query; no row means 404.
    const probe = await outsider.client.from("organization_members").select("role").eq("organization_id", orgA).eq("user_id", outsider.id).eq("status", "active").maybeSingle();
    assert.equal(probe.data, null);
    const spoof = await outsider.client.from("organization_members").select("role").eq("organization_id", orgA).eq("user_id", owner.id).maybeSingle();
    assert.equal(spoof.data, null, "outsider read another user's membership by guessing ids");
  });
});
