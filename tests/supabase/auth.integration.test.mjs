// Live Supabase Auth tests against the shared project (npm run test:supabase).
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { createFixtures, deniedOrEmpty, RUN_ID, EVIDENCE_BUCKET } from "./support.mjs";

describe(`Supabase authentication (${RUN_ID})`, () => {
  let fx;
  let member;

  before(async () => {
    fx = createFixtures();
    member = await fx.createConfirmedUser("auth-member");
  });

  after(async () => {
    await fx?.cleanup();
  });

  test("a new account can register through the public sign-up API", async () => {
    const client = fx.anonClient();
    const email = fx.email("register");
    const password = fx.password();
    const { data, error } = await client.auth.signUp({ email, password });
    assert.equal(error, null, `sign-up failed: ${error?.code ?? error?.message}`);
    assert.ok(data.user?.id, "sign-up returned no user");
    fx.trackUser(data.user.id);
    assert.equal(data.user.email, email);

    // The trigger created a profile row for the new identity.
    const { data: profile } = await fx.admin.from("profiles").select("id").eq("id", data.user.id).maybeSingle();
    assert.equal(profile?.id, data.user.id, "profile row was not created for the new user");

    if (data.session) {
      // Email confirmation is disabled on this project: the user is signed in immediately.
      assert.equal(data.session.user.id, data.user.id);
      return;
    }

    // Email confirmation is enabled: sign-in must be refused until the address is confirmed.
    const before = await fx.anonClient().auth.signInWithPassword({ email, password });
    assert.equal(before.error?.code, "email_not_confirmed");

    // Simulate the user clicking the confirmation link, then sign in for real.
    const confirm = await fx.admin.auth.admin.updateUserById(data.user.id, { email_confirm: true });
    assert.equal(confirm.error, null);
    const afterConfirm = await fx.anonClient().auth.signInWithPassword({ email, password });
    assert.equal(afterConfirm.error, null);
    assert.equal(afterConfirm.data.user.id, data.user.id);
  });

  test("invalid credentials are rejected", async () => {
    const { data, error } = await fx.anonClient().auth.signInWithPassword({ email: member.email, password: "wrong-password-123" });
    assert.equal(error?.code, "invalid_credentials");
    assert.equal(data.session, null);

    const unknown = await fx.anonClient().auth.signInWithPassword({ email: fx.email("nobody"), password: "whatever-123" });
    assert.equal(unknown.error?.code, "invalid_credentials", "unknown and wrong-password accounts must look identical");
  });

  test("a registered account can sign in and its token verifies", async () => {
    const { client, session } = await fx.signIn(member);
    assert.ok(session.access_token && session.refresh_token);

    const claims = await client.auth.getClaims();
    assert.equal(claims.error, null);
    assert.equal(claims.data.claims.sub, member.id);
    assert.equal(claims.data.claims.role, "authenticated");

    const fromServer = await client.auth.getUser();
    assert.equal(fromServer.data.user?.id, member.id);
  });

  test("sessions refresh and keep the same identity", async () => {
    const { client, session } = await fx.signIn(member);
    const refreshed = await client.auth.refreshSession({ refresh_token: session.refresh_token });
    assert.equal(refreshed.error, null);
    assert.equal(refreshed.data.user.id, member.id);
    assert.notEqual(refreshed.data.session.refresh_token, session.refresh_token, "refresh tokens rotate");
  });

  test("sign-out revokes the session's refresh token", async () => {
    const { client, session } = await fx.signIn(member);
    const out = await client.auth.signOut({ scope: "local" });
    assert.equal(out.error, null);

    const { data: local } = await client.auth.getSession();
    assert.equal(local.session, null, "client still holds a session after sign-out");

    const reuse = await fx.anonClient().auth.refreshSession({ refresh_token: session.refresh_token });
    assert.ok(reuse.error, "revoked refresh token could still mint a session");
  });

  test("anonymous clients cannot read or create private data", async () => {
    const anon = fx.anonClient();
    for (const table of ["profiles", "organizations", "organization_members", "organization_wallets", "organization_verifications", "platform_admins"]) {
      const result = await anon.from(table).select("*").limit(1);
      assert.ok(deniedOrEmpty(result), `anon could read ${table}`);
    }
    const rpc = await anon.rpc("create_organization", { p_name: `${RUN_ID} anon org` });
    assert.ok(rpc.error, "anon created an organization");

    const listing = await anon.storage.from(EVIDENCE_BUCKET).list();
    assert.ok(deniedOrEmpty(listing), "anon could list evidence");
  });
});
