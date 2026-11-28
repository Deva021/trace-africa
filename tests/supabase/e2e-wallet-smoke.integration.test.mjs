// Live T1.7 End-to-End Smoke Test: Auth, Wallet Ownership Proof, Authority Binding,
// Admin Verification, On-Chain Reconciliation, and Cross-Tenant Security (npm run test:supabase).
import { generateKeyPairSync, randomUUID, sign as cryptoSign } from "node:crypto";
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { encodeBase58, getOrganizationPda, TRACEAFRICA_PROGRAM_ID } from "../../apps/web/src/lib/solana/pda.ts";
import { verifyWalletOwnershipSignature } from "../../apps/web/src/lib/solana/wallet-authority.ts";
import { createFixtures, deniedOrEmpty, RUN_ID } from "./support.mjs";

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

  test("Owner completes Ed25519 challenge-response to bind wallet; replay is rejected", async () => {
    const challengeRes = await ownerA.client.rpc("create_wallet_ownership_challenge", {
      p_organization_id: orgA,
      p_wallet_address: walletA.address,
      p_cluster: "devnet",
    });
    assert.equal(challengeRes.error, null, challengeRes.error?.message);
    const challenge = challengeRes.data[0];

    const signature = walletA.sign(challenge.message);
    assert.equal(
      verifyWalletOwnershipSignature({
        walletAddress: walletA.address,
        message: challenge.message,
        signatureBase58: signature,
      }),
      true
    );

    const bindRes = await ownerA.client.rpc("bind_organization_wallet", {
      p_challenge_id: challenge.challenge_id,
      p_signature: signature,
    });
    assert.equal(bindRes.error, null, bindRes.error?.message);
    assert.ok(bindRes.data);

    // Challenge replay must fail with TA019
    const replayRes = await ownerA.client.rpc("bind_organization_wallet", {
      p_challenge_id: challenge.challenge_id,
      p_signature: signature,
    });
    assert.equal(replayRes.error?.code, "TA019");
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

  test("Platform-verified organization status is reconciled on-chain; ordinary users cannot reconcile", async () => {
    const { address: orgPda } = getOrganizationPda(orgA, TRACEAFRICA_PROGRAM_ID);
    const txSig = encodeBase58(new Uint8Array(64).fill(7));

    // Owner cannot self-reconcile platform-verified status
    const ownerReconcile = await ownerA.client.rpc("reconcile_organization_onchain_state", {
      p_organization_id: orgA,
      p_program_id: TRACEAFRICA_PROGRAM_ID,
      p_organization_pda: orgPda,
      p_authority_wallet: walletA.address,
      p_onchain_verification_status: 2,
      p_onchain_is_active: true,
      p_tx_signature: txSig,
      p_cluster: "devnet",
    });
    assert.equal(ownerReconcile.error?.code, "42501");

    // Admin cannot reconcile Verified (2) while org is still unverified (TA022)
    const prematureReconcile = await adminUser.client.rpc("reconcile_organization_onchain_state", {
      p_organization_id: orgA,
      p_program_id: TRACEAFRICA_PROGRAM_ID,
      p_organization_pda: orgPda,
      p_authority_wallet: walletA.address,
      p_onchain_verification_status: 2,
      p_onchain_is_active: true,
      p_tx_signature: txSig,
      p_cluster: "devnet",
    });
    assert.equal(prematureReconcile.error?.code, "TA022");

    // Submit and approve verification off-chain, then reconcile on-chain
    const submitRes = await ownerA.client.rpc("submit_organization_verification", {
      p_organization_id: orgA,
      p_submission_notes: "T1.7 smoke test verification",
      p_evidence: [],
    });
    assert.equal(submitRes.error, null, submitRes.error?.message);

    const approveRes = await adminUser.client.rpc("admin_review_organization_verification", {
      p_verification_id: submitRes.data,
      p_decision: "approve",
      p_reason: "Approved in T1.7 e2e smoke test",
    });
    assert.equal(approveRes.error, null, approveRes.error?.message);

    const reconcileRes = await adminUser.client.rpc("reconcile_organization_onchain_state", {
      p_organization_id: orgA,
      p_program_id: TRACEAFRICA_PROGRAM_ID,
      p_organization_pda: orgPda,
      p_authority_wallet: walletA.address,
      p_onchain_verification_status: 2,
      p_onchain_is_active: true,
      p_tx_signature: txSig,
      p_cluster: "devnet",
    });
    assert.equal(reconcileRes.error, null, reconcileRes.error?.message);
    assert.ok(reconcileRes.data);
  });
});
