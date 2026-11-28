// Live T1.7 End-to-End Smoke Test: Auth, Wallet Ownership Proof, Authority Binding,
// Admin Verification, On-Chain Reconciliation, and Cross-Tenant Security (npm run test:supabase).
import { generateKeyPairSync, randomUUID, sign as cryptoSign } from "node:crypto";
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PublicKey } from "@solana/web3.js";
import { organizationPda } from "../../apps/web/src/lib/solana/pda.ts";
import { encodeBase58, verifyWalletOwnershipSignature } from "../../apps/web/src/lib/solana/wallet-authority.ts";
import { createFixtures, deniedOrEmpty, RUN_ID } from "./support.mjs";

const PROGRAM_ID = JSON.parse(readFileSync(new URL("../../apps/web/src/lib/solana/idl/traceafrica.json", import.meta.url), "utf8")).address;

/** What the bindWalletAction Server Action does after authorizing the owner. */
async function serverBind(fx, owner, challengeId, signature) {
  const { data: challenge, error } = await owner.client
    .from("organization_wallet_challenges")
    .select("wallet_address, message")
    .eq("id", challengeId)
    .single();
  assert.equal(error, null, error?.message);
  if (!verifyWalletOwnershipSignature({ walletAddress: challenge.wallet_address, message: challenge.message, signatureBase58: signature })) {
    return { rejectedByServer: true };
  }
  return fx.admin.rpc("bind_organization_wallet", { p_challenge_id: challengeId, p_signature: signature, p_acting_user_id: owner.id });
}

function generateTestWallet() {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const spki = publicKey.export({ format: "der", type: "spki" });
  const rawPubkey = spki.subarray(spki.length - 32);
  const address = encodeBase58(new Uint8Array(rawPubkey));
  return {
    address,
    sign(message) {
      const sig = cryptoSign(null, Buffer.from(message, "utf8"), privateKey);
      return encodeBase58(new Uint8Array(sig));
    },
  };
}

describe(`T1.7 End-to-end auth, wallet authority & organization smoke (${RUN_ID})`, () => {
  let fx;
  let ownerA;
  let viewerA;
  let ownerB;
  let adminUser;
  let orgA;
  let orgB;
  let walletA;
  let arbitraryWallet;

  async function user(label) {
    const created = await fx.createConfirmedUser(label);
    return { ...created, ...(await fx.signIn(created)) };
  }

  before(async () => {
    fx = createFixtures();
    walletA = generateTestWallet();
    arbitraryWallet = generateTestWallet();

    [ownerA, viewerA, ownerB, adminUser] = await Promise.all([
      user("t17-owner-a"),
      user("t17-viewer-a"),
      user("t17-owner-b"),
      user("t17-admin"),
    ]);

    const createdA = await ownerA.client.rpc("create_organization_idempotent", {
      p_request_id: randomUUID(),
      p_name: `${RUN_ID} Kaffa Coffee Cooperative`,
      p_country_code: "ET",
    });
    assert.equal(createdA.error, null, createdA.error?.message);
    orgA = createdA.data;
    fx.trackOrganization(orgA);

    await fx.inviteAndAccept(ownerA, orgA, viewerA, "viewer");

    const createdB = await ownerB.client.rpc("create_organization_idempotent", {
      p_request_id: randomUUID(),
      p_name: `${RUN_ID} Kibuye Minerals`,
      p_country_code: "RW",
    });
    assert.equal(createdB.error, null, createdB.error?.message);
    orgB = createdB.data;
    fx.trackOrganization(orgB);

    const grant = await fx.admin.from("platform_admins").insert({
      user_id: adminUser.id,
      grant_reason: `${RUN_ID} T1.7 smoke test fixture`,
    });
    assert.equal(grant.error, null, grant.error?.message);
  });

  after(async () => {
    await fx?.cleanup();
  });

  test("Viewer and outsider cannot issue wallet ownership challenges or bind wallets", async () => {
    const viewerAttempt = await viewerA.client.rpc("create_wallet_ownership_challenge", {
      p_organization_id: orgA,
      p_wallet_address: walletA.address,
      p_cluster: "devnet",
    });
    assert.equal(viewerAttempt.error?.code, "42501");

    const outsiderAttempt = await ownerB.client.rpc("create_wallet_ownership_challenge", {
      p_organization_id: orgA,
      p_wallet_address: arbitraryWallet.address,
      p_cluster: "devnet",
    });
    assert.equal(outsiderAttempt.error?.code, "42501");
  });

  test("Owners cannot bind directly; the server binds only after verifying the stored challenge", async () => {
    const challengeRes = await ownerA.client.rpc("create_wallet_ownership_challenge", {
      p_organization_id: orgA,
      p_wallet_address: walletA.address,
      p_cluster: "devnet",
    });
    assert.equal(challengeRes.error, null, challengeRes.error?.message);
    const challenge = challengeRes.data[0];

    // The old exploit: a garbage "signature" sent straight to the database.
    const garbage = encodeBase58(new Uint8Array(64).fill(1));
    const direct = await ownerA.client.rpc("bind_organization_wallet", {
      p_challenge_id: challenge.challenge_id,
      p_signature: garbage,
      p_acting_user_id: ownerA.id,
    });
    assert.ok(direct.error, "owner must not be able to call the bind RPC");
    const legacy = await ownerA.client.rpc("bind_organization_wallet", { p_challenge_id: challenge.challenge_id, p_signature: garbage });
    assert.ok(legacy.error, "the old 2-argument RPC must be gone");

    // A valid signature from a DIFFERENT wallet is refused by the server.
    const wrongWallet = await serverBind(fx, ownerA, challenge.challenge_id, arbitraryWallet.sign(challenge.message));
    assert.equal(wrongWallet.rejectedByServer, true);

    // The right wallet signing the stored message binds it.
    const bindRes = await serverBind(fx, ownerA, challenge.challenge_id, walletA.sign(challenge.message));
    assert.equal(bindRes.error, null, bindRes.error?.message);
    assert.ok(bindRes.data);

    // Replay of a used challenge fails with TA019.
    const replay = await serverBind(fx, ownerA, challenge.challenge_id, walletA.sign(challenge.message));
    assert.equal(replay.error?.code, "TA019");
  });

  test("The same wallet cannot be the signer of two organizations", async () => {
    const challengeRes = await ownerB.client.rpc("create_wallet_ownership_challenge", {
      p_organization_id: orgB,
      p_wallet_address: walletA.address,
      p_cluster: "devnet",
    });
    assert.equal(challengeRes.error, null, challengeRes.error?.message);
    const challenge = challengeRes.data[0];
    const res = await serverBind(fx, ownerB, challenge.challenge_id, walletA.sign(challenge.message));
    assert.equal(res.error?.code, "TA023");
  });

  test("Authorized bound wallet is verified; arbitrary wallet and cross-tenant reads are rejected", async () => {
    const authValid = await ownerA.client.rpc("verify_organization_wallet_authority", {
      p_organization_id: orgA,
      p_wallet_address: walletA.address,
      p_cluster: "devnet",
    });
    assert.equal(authValid.data, true);

    const authArbitrary = await ownerA.client.rpc("verify_organization_wallet_authority", {
      p_organization_id: orgA,
      p_wallet_address: arbitraryWallet.address,
      p_cluster: "devnet",
    });
    assert.equal(authArbitrary.data, false);

    // Cross-tenant read must be denied
    const crossRead = await ownerB.client
      .from("organization_wallets")
      .select("id, wallet_address")
      .eq("organization_id", orgA);
    assert.ok(deniedOrEmpty(crossRead));
  });

  test("On-chain state can only be recorded by the server, never by users", async () => {
    const pda = organizationPda(orgA, new PublicKey(PROGRAM_ID)).toBase58();
    const fakeTx = encodeBase58(new Uint8Array(64).fill(7));
    const args = {
      p_organization_id: orgA,
      p_cluster: "devnet",
      p_program_id: PROGRAM_ID,
      p_organization_pda: pda,
      p_authority_wallet: walletA.address,
      p_onchain_verification_status: 2,
      p_onchain_is_active: true,
      p_last_tx_signature: fakeTx,
      p_reconciled_by: ownerA.id,
    };
    for (const actor of [ownerA, adminUser]) {
      const res = await actor.client.rpc("record_organization_onchain_state", args);
      assert.ok(res.error, "a signed-in user (even a platform admin) must not write chain state");
    }
    const legacy = await adminUser.client.rpc("reconcile_organization_onchain_state", {
      p_organization_id: orgA, p_program_id: PROGRAM_ID, p_organization_pda: pda, p_authority_wallet: walletA.address,
      p_onchain_verification_status: 2, p_onchain_is_active: true, p_tx_signature: fakeTx, p_cluster: "devnet",
    });
    assert.ok(legacy.error, "the old client-callable reconcile RPC must be gone");

    // The server (after reading the account from Solana) records it; members can read it.
    const recorded = await fx.admin.rpc("record_organization_onchain_state", { ...args, p_onchain_verification_status: 0 });
    assert.equal(recorded.error, null, recorded.error?.message);
    const read = await ownerA.client.from("organization_onchain_syncs").select("organization_pda, onchain_verification_status").eq("organization_id", orgA).single();
    assert.deepEqual(read.data, { organization_pda: pda, onchain_verification_status: 0 });
    assert.ok(deniedOrEmpty(await ownerB.client.from("organization_onchain_syncs").select("id").eq("organization_id", orgA)));
  });
});
