// T1.7 — Unit and smoke tests for wallet ownership proof, authority enforcement,
// and off-chain / on-chain organization verification reconciliation.
import { generateKeyPairSync, randomUUID, sign as cryptoSign } from "node:crypto";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";
import {
  authorizeSignedOrganizationAction,
  encodeBase58,
  isValidEd25519Signature,
  isValidSolanaAddress,
  isVerificationStatusReconciled,
  mapOffChainToOnChainVerificationStatus,
  verifyWalletOwnershipSignature,
} from "../apps/web/src/lib/solana/wallet-authority.ts";
import { hasOrganizationPermission } from "../apps/web/src/features/organizations/permissions.ts";

const OnChainVerificationStatus = {
  SelfRegistered: 0,
  PendingReview: 1,
  Verified: 2,
  Rejected: 3,
  Revoked: 4,
};

function generateSolanaTestWallet() {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  // Ed25519 SPKI DER is 44 bytes: 12-byte ASN.1 header + 32-byte raw public key
  const spki = publicKey.export({ format: "der", type: "spki" });
  const rawPubkey = spki.subarray(spki.length - 32);
  const address = encodeBase58(new Uint8Array(rawPubkey));
  return {
    address,
    signMessage(message) {
      const sig = cryptoSign(null, Buffer.from(message, "utf8"), privateKey);
      return encodeBase58(new Uint8Array(sig));
    },
  };
}

test("T1.7: Ed25519 wallet ownership proof verifies valid signature and rejects tampering", () => {
  const ownerWallet = generateSolanaTestWallet();
  const orgId = randomUUID();
  const message = `TraceAfrica Wallet Ownership Proof\nOrganization: ${orgId}\nWallet: ${ownerWallet.address}\nCluster: devnet\nNonce: abc123`;
  const signature = ownerWallet.signMessage(message);

  assert.ok(isValidSolanaAddress(ownerWallet.address));
  assert.ok(isValidEd25519Signature(signature));
  assert.equal(
    verifyWalletOwnershipSignature({
      walletAddress: ownerWallet.address,
      message,
      signatureBase58: signature,
    }),
    true
  );

  // Tampered message must fail
  assert.equal(
    verifyWalletOwnershipSignature({
      walletAddress: ownerWallet.address,
      message: `${message}\nTampered: true`,
      signatureBase58: signature,
    }),
    false
  );

  // Different wallet claiming the same signature must fail
  const arbitraryWallet = generateSolanaTestWallet();
  assert.equal(
    verifyWalletOwnershipSignature({
      walletAddress: arbitraryWallet.address,
      message,
      signatureBase58: signature,
    }),
    false
  );
});

test("T1.7: linked authorized wallet can sign permitted actions; arbitrary or revoked wallets cannot", () => {
  const orgId = randomUUID();
  const authorizedWallet = generateSolanaTestWallet();
  const arbitraryWallet = generateSolanaTestWallet();
  const actionPayload = `register_batch:${orgId}:batch-001`;

  const validSig = authorizedWallet.signMessage(actionPayload);
  const allowed = authorizeSignedOrganizationAction({
    organizationLifecycleStatus: "active",
    boundWalletAddress: authorizedWallet.address,
    boundAuthorityStatus: "active",
    signerWalletAddress: authorizedWallet.address,
    message: actionPayload,
    signatureBase58: validSig,
  });
  assert.equal(allowed.authorized, true);

  // Arbitrary wallet signing its own valid signature must be rejected
  const arbitrarySig = arbitraryWallet.signMessage(actionPayload);
  const rejectedArbitrary = authorizeSignedOrganizationAction({
    organizationLifecycleStatus: "active",
    boundWalletAddress: authorizedWallet.address,
    boundAuthorityStatus: "active",
    signerWalletAddress: arbitraryWallet.address,
    message: actionPayload,
    signatureBase58: arbitrarySig,
  });
  assert.equal(rejectedArbitrary.authorized, false);
  assert.match(rejectedArbitrary.reason, /does not match/);

  // Revoked wallet must be rejected even with valid signature
  const rejectedRevoked = authorizeSignedOrganizationAction({
    organizationLifecycleStatus: "active",
    boundWalletAddress: authorizedWallet.address,
    boundAuthorityStatus: "revoked",
    signerWalletAddress: authorizedWallet.address,
    message: actionPayload,
    signatureBase58: validSig,
  });
  assert.equal(rejectedRevoked.authorized, false);
  assert.match(rejectedRevoked.reason, /active bound signing wallet/);

  // Suspended organization must be rejected
  const rejectedSuspended = authorizeSignedOrganizationAction({
    organizationLifecycleStatus: "suspended",
    boundWalletAddress: authorizedWallet.address,
    boundAuthorityStatus: "active",
    signerWalletAddress: authorizedWallet.address,
    message: actionPayload,
    signatureBase58: validSig,
  });
  assert.equal(rejectedSuspended.authorized, false);
});

test("T1.7: off-chain and on-chain verification status reconciliation detects matches and drift", () => {
  assert.equal(
    mapOffChainToOnChainVerificationStatus("unverified"),
    OnChainVerificationStatus.SelfRegistered
  );
  assert.equal(
    mapOffChainToOnChainVerificationStatus("pending"),
    OnChainVerificationStatus.PendingReview
  );
  assert.equal(
    mapOffChainToOnChainVerificationStatus("verified"),
    OnChainVerificationStatus.Verified
  );
  assert.equal(
    mapOffChainToOnChainVerificationStatus("rejected"),
    OnChainVerificationStatus.Rejected
  );
  assert.equal(
    mapOffChainToOnChainVerificationStatus("revoked"),
    OnChainVerificationStatus.Revoked
  );

  assert.equal(
    isVerificationStatusReconciled("verified", OnChainVerificationStatus.Verified),
    true
  );
  assert.equal(
    isVerificationStatusReconciled("revoked", OnChainVerificationStatus.Verified),
    false
  );
});

test("T1.7: only organization owners hold organization.editIdentity (wallet binding) permission", () => {
  assert.equal(hasOrganizationPermission("owner", "organization.editIdentity"), true);
  assert.equal(hasOrganizationPermission("editor", "organization.editIdentity"), false);
  assert.equal(hasOrganizationPermission("viewer", "organization.editIdentity"), false);
});

test("T1.7: user-facing wallet RPCs are defined and never executable by anon", () => {
  const sql = readFileSync(
    new URL("../supabase/migrations/20261128200000_wallet_authority_onchain_reconciliation.sql", import.meta.url),
    "utf8"
  );
  for (const fn of ["create_wallet_ownership_challenge", "revoke_organization_wallet", "verify_organization_wallet_authority"]) {
    assert.match(sql, new RegExp(`create function public\\.${fn}\\(`));
    assert.match(sql, new RegExp(`revoke all on function public\\.${fn}\\([^)]*\\) from public, anon;`));
  }
});

test("T1.7 fix: binding and chain-state recording are server-only (service_role)", () => {
  const sql = readFileSync(new URL("../supabase/migrations/20261129120000_wallet_binding_hardening.sql", import.meta.url), "utf8");
  // The vulnerable client-callable versions are dropped...
  assert.match(sql, /drop function public\.bind_organization_wallet\(uuid, text\);/);
  assert.match(sql, /drop function public\.reconcile_organization_onchain_state\(/);
  // ...and the replacements are revoked from every client role and granted to service_role only.
  for (const signature of [
    "bind_organization_wallet\\(uuid, text, uuid\\)",
    "record_organization_onchain_state\\(uuid, text, text, text, text, smallint, boolean, text, uuid\\)",
  ]) {
    assert.match(sql, new RegExp(`revoke all on function public\\.${signature}\\s+from public, anon, authenticated;`));
    assert.match(sql, new RegExp(`grant execute on function public\\.${signature}\\s+to service_role;`));
    assert.doesNotMatch(sql, new RegExp(`grant execute on function public\\.${signature}[^;]*authenticated`));
  }
});

test("T1.7 fix: the bind action verifies the signature against the challenge stored in the database", () => {
  const source = readFileSync(new URL("../apps/web/src/features/organizations/wallet-actions.ts", import.meta.url), "utf8");
  const bind = source.slice(source.indexOf("export async function bindWalletAction"), source.indexOf("export async function revokeWalletAction"));
  assert.match(bind, /from\("organization_wallet_challenges"\)/, "challenge must be loaded from the database");
  assert.match(bind, /walletAddress: challenge\.wallet_address/);
  assert.match(bind, /message: challenge\.message/);
  assert.doesNotMatch(bind, /formData|challengeMessage|input\.walletAddress/, "must not trust browser-supplied wallet or message");
  assert.ok(bind.indexOf("verifyWalletOwnershipSignature") < bind.indexOf("bind_organization_wallet"), "verify before binding");
});
