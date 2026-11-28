import { createPublicKey, verify as cryptoVerify } from "node:crypto";

// Dependency-free helpers (importable from Node tests): Base58, Ed25519 wallet-ownership
// signature checks and off-chain <-> on-chain verification status mapping.

/** SPKI DER prefix for an Ed25519 32-byte raw public key (RFC 8410). */
const ED25519_SPKI_PREFIX = Buffer.from("302a300506032b6570032100", "hex");
const BASE58_ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const BASE58_ADDRESS_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const BASE58_SIGNATURE_RE = /^[1-9A-HJ-NP-Za-km-z]{64,88}$/;
// BigInt() calls instead of bigint literals (58n): the app tsconfig targets ES2017.
const B0 = BigInt(0);
const B58 = BigInt(58);
const B256 = BigInt(256);

export function decodeBase58(value: string): Uint8Array {
  let number = B0;
  for (const char of value) {
    const digit = BASE58_ALPHABET.indexOf(char);
    if (digit === -1) {
      throw new Error(`Invalid Base58 character: ${char}`);
    }
    number = number * B58 + BigInt(digit);
  }
  const bytes: number[] = [];
  while (number > B0) {
    bytes.unshift(Number(number % B256));
    number /= B256;
  }
  for (const char of value) {
    if (char !== "1") break;
    bytes.unshift(0);
  }
  return Uint8Array.from(bytes);
}

export function encodeBase58(bytes: Uint8Array): string {
  let number = B0;
  for (const byte of bytes) {
    number = number * B256 + BigInt(byte);
  }
  let out = "";
  while (number > B0) {
    out = BASE58_ALPHABET[Number(number % B58)] + out;
    number /= B58;
  }
  for (const byte of bytes) {
    if (byte !== 0) break;
    out = "1" + out;
  }
  return out;
}

/** A Base58 string that decodes to exactly 32 bytes (a Solana public key). */
export function isValidSolanaAddress(address: string): boolean {
  if (!BASE58_ADDRESS_RE.test(address)) return false;
  try {
    return decodeBase58(address).length === 32;
  } catch {
    return false;
  }
}

/** A Base58 string that decodes to exactly 64 bytes (an Ed25519 signature). */
export function isValidEd25519Signature(signature: string): boolean {
  if (!BASE58_SIGNATURE_RE.test(signature)) return false;
  try {
    return decodeBase58(signature).length === 64;
  } catch {
    return false;
  }
}

/** Verifies a detached Ed25519 signature by `walletAddress` over the exact UTF-8 `message`. */
export function verifyWalletOwnershipSignature(params: {
  walletAddress: string;
  message: string;
  signatureBase58: string;
}): boolean {
  const { walletAddress, message, signatureBase58 } = params;
  if (!message || !isValidSolanaAddress(walletAddress) || !isValidEd25519Signature(signatureBase58)) {
    return false;
  }
  try {
    const key = createPublicKey({
      key: Buffer.concat([ED25519_SPKI_PREFIX, Buffer.from(decodeBase58(walletAddress))]),
      format: "der",
      type: "spki",
    });
    return cryptoVerify(null, Buffer.from(message, "utf8"), key, Buffer.from(decodeBase58(signatureBase58)));
  } catch {
    return false;
  }
}

export type OffChainVerificationStatus = "unverified" | "pending" | "verified" | "rejected" | "revoked";

/** On-chain `VerificationStatus` variant order (Borsh index) for each Supabase status. */
const ONCHAIN_INDEX: Record<OffChainVerificationStatus, number> = {
  unverified: 0, // SelfRegistered
  pending: 1, // PendingReview
  verified: 2, // Verified
  rejected: 3, // Rejected
  revoked: 4, // Revoked
};

const OFFCHAIN_BY_INDEX: readonly OffChainVerificationStatus[] = ["unverified", "pending", "verified", "rejected", "revoked"];

export function mapOffChainToOnChainVerificationStatus(status: OffChainVerificationStatus): number {
  return ONCHAIN_INDEX[status];
}

export function mapOnChainToOffChainVerificationStatus(index: number): OffChainVerificationStatus | null {
  return OFFCHAIN_BY_INDEX[index] ?? null;
}

export function isVerificationStatusReconciled(offChain: OffChainVerificationStatus, onChainIndex: number): boolean {
  return ONCHAIN_INDEX[offChain] === onChainIndex;
}

export type WalletActionAuthorizationInput = {
  organizationLifecycleStatus: "active" | "suspended" | "closed";
  boundWalletAddress: string | null;
  boundAuthorityStatus: "pending" | "active" | "revoked" | null;
  signerWalletAddress: string;
  message: string;
  signatureBase58: string;
};

export type WalletActionAuthorizationResult = { authorized: true } | { authorized: false; reason: string };

/**
 * Off-chain pre-check for a wallet-signed organization action: the organization is
 * active, it has an active bound wallet, the signer is that wallet, and the signature
 * verifies. The Anchor program still enforces signers on chain independently.
 */
export function authorizeSignedOrganizationAction(input: WalletActionAuthorizationInput): WalletActionAuthorizationResult {
  if (input.organizationLifecycleStatus !== "active") {
    return { authorized: false, reason: "Organization is not active and cannot execute signed actions." };
  }
  if (!input.boundWalletAddress || input.boundAuthorityStatus !== "active") {
    return { authorized: false, reason: "Organization does not have an active bound signing wallet." };
  }
  if (input.signerWalletAddress !== input.boundWalletAddress) {
    return { authorized: false, reason: "Signer wallet does not match the organization's bound authority wallet." };
  }
  const valid = verifyWalletOwnershipSignature({
    walletAddress: input.signerWalletAddress,
    message: input.message,
    signatureBase58: input.signatureBase58,
  });
  return valid ? { authorized: true } : { authorized: false, reason: "Invalid Ed25519 signature for the bound authority wallet." };
}
