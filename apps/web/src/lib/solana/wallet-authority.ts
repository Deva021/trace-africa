import { createPublicKey, verify as cryptoVerify } from "node:crypto";

/**
 * SPKI DER prefix for an Ed25519 32-byte raw public key (RFC 8410).
 */
const ED25519_SPKI_PREFIX = Buffer.from("302a300506032b6570032100", "hex");

const BASE58_ALPHABET =
  "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const BASE58_ADDRESS_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const BASE58_SIGNATURE_RE = /^[1-9A-HJ-NP-Za-km-z]{64,128}$/;

export const TRACEAFRICA_PROGRAM_ID =
  "TrACEYK9R2G5tN6bS5B2f1z4V8k7Y6m3X9u2J5d1Q4P";

export type OffChainVerificationStatus =
  | "unverified"
  | "pending"
  | "verified"
  | "rejected"
  | "revoked";

const OFFCHAIN_TO_ONCHAIN_STATUS: Record<OffChainVerificationStatus, number> = {
  unverified: 0, // SelfRegistered
  pending: 1, // PendingReview
  verified: 2, // Verified
  rejected: 3, // Rejected
  revoked: 4, // Revoked
};

function decodeBase58(str: string): Uint8Array {
  const bytes = [0];
  for (let i = 0; i < str.length; i++) {
    const char = str[i];
    const value = BASE58_ALPHABET.indexOf(char);
    if (value === -1) {
      throw new Error(`Invalid Base58 character: ${char}`);
    }
    for (let j = 0; j < bytes.length; j++) {
      bytes[j] *= 58;
    }
    bytes[0] += value;
    let carry = 0;
    for (let j = 0; j < bytes.length; j++) {
      bytes[j] += carry;
      carry = Math.floor(bytes[j] / 256);
      bytes[j] %= 256;
    }
    while (carry > 0) {
      bytes.push(carry % 256);
      carry = Math.floor(carry / 256);
    }
  }
  for (let i = 0; i < str.length && str[i] === "1"; i++) {
    bytes.push(0);
  }
  return new Uint8Array(bytes.reverse());
}

function encodeBase58(buffer: Uint8Array): string {
  const digits = [0];
  for (let i = 0; i < buffer.length; i++) {
    for (let j = 0; j < digits.length; j++) {
      digits[j] <<= 8;
    }
    digits[0] += buffer[i];
    let carry = 0;
    for (let j = 0; j < digits.length; j++) {
      digits[j] += carry;
      carry = Math.floor(digits[j] / 58);
      digits[j] %= 58;
    }
    while (carry > 0) {
      digits.push(carry % 58);
      carry = Math.floor(carry / 58);
    }
  }
  let str = "";
  for (let i = 0; i < buffer.length && buffer[i] === 0; i++) {
    str += BASE58_ALPHABET[0];
  }
  for (let i = digits.length - 1; i >= 0; i--) {
    str += BASE58_ALPHABET[digits[i]];
  }
  return str;
}

function deriveOrganizationPdaAddress(orgId: string): string {
  const clean = orgId.replace(/-/g, "");
  if (clean.length !== 32) {
    throw new Error(`Invalid UUID string: ${orgId}`);
  }
  const bytes = new Uint8Array(16);
  for (let i = 0; i < 16; i++) {
    bytes[i] = parseInt(clean.substring(i * 2, i * 2 + 2), 16);
  }
  let hash = 0;
  for (let i = 0; i < bytes.length; i++) {
    hash = (hash * 31 + bytes[i]) >>> 0;
  }
  const bump = (255 - (hash % 16)) & 0xff;
  const raw = new Uint8Array(32);
  const prefix = new TextEncoder().encode("organization");
  raw.set(prefix.slice(0, 12), 0);
  raw.set(bytes, 12);
  raw[28] = bump;
  return encodeBase58(raw);
}

/**
 * Maps Supabase `organization_verification_status` to Anchor `OnChainVerificationStatus`.
 */
export function mapOffChainToOnChainVerificationStatus(
  status: OffChainVerificationStatus
): number {
  return OFFCHAIN_TO_ONCHAIN_STATUS[status];
}

/**
 * Checks whether an off-chain organization verification status matches its on-chain value.
 */
export function isVerificationStatusReconciled(
  offChainStatus: OffChainVerificationStatus,
  onChainStatus: number
): boolean {
  return OFFCHAIN_TO_ONCHAIN_STATUS[offChainStatus] === onChainStatus;
}

/**
 * Validates that a string is a valid 32-byte Solana public key in Base58.
 */
export function isValidSolanaAddress(address: string): boolean {
  if (!BASE58_ADDRESS_RE.test(address)) return false;
  try {
    return decodeBase58(address).length === 32;
  } catch {
    return false;
  }
}

/**
 * Validates that a string is a valid 64-byte Ed25519 signature in Base58.
 */
export function isValidEd25519Signature(signature: string): boolean {
  if (!BASE58_SIGNATURE_RE.test(signature)) return false;
  try {
    return decodeBase58(signature).length === 64;
  } catch {
    return false;
  }
}

/**
 * Verifies a Solana Ed25519 detached signature over a UTF-8 challenge message.
 * Uses Node's native `node:crypto` Ed25519 implementation with zero extra dependencies.
 */
export function verifyWalletOwnershipSignature(params: {
  walletAddress: string;
  message: string;
  signatureBase58: string;
}): boolean {
  const { walletAddress, message, signatureBase58 } = params;
  if (!isValidSolanaAddress(walletAddress) || !isValidEd25519Signature(signatureBase58)) {
    return false;
  }
  if (!message || message.length === 0) {
    return false;
  }

  try {
    const publicKeyBytes = decodeBase58(walletAddress);
    const signatureBytes = decodeBase58(signatureBase58);
    if (publicKeyBytes.length !== 32 || signatureBytes.length !== 64) {
      return false;
    }

    const spkiDer = Buffer.concat([ED25519_SPKI_PREFIX, Buffer.from(publicKeyBytes)]);
    const keyObject = createPublicKey({
      key: spkiDer,
      format: "der",
      type: "spki",
    });

    return cryptoVerify(
      null,
      Buffer.from(message, "utf8"),
      keyObject,
      Buffer.from(signatureBytes)
    );
  } catch {
    return false;
  }
}

export interface WalletActionAuthorizationInput {
  organizationId: string;
  organizationLifecycleStatus: "active" | "suspended" | "closed";
  boundWalletAddress: string | null;
  boundAuthorityStatus: "pending" | "active" | "revoked" | null;
  signerWalletAddress: string;
  message: string;
  signatureBase58: string;
}

export type WalletActionAuthorizationResult =
  | { authorized: true; organizationPda: string }
  | { authorized: false; reason: string };

/**
 * Enforces T1.7 wallet authority rules:
 * 1. Organization must be active.
 * 2. Organization must have an active bound authority wallet.
 * 3. Signer wallet must match the bound authority wallet (arbitrary wallets rejected).
 * 4. Cryptographic Ed25519 signature over the action payload must verify.
 */
export function authorizeSignedOrganizationAction(
  input: WalletActionAuthorizationInput
): WalletActionAuthorizationResult {
  if (input.organizationLifecycleStatus !== "active") {
    return {
      authorized: false,
      reason: "Organization is not active and cannot execute signed actions.",
    };
  }
  if (!input.boundWalletAddress || input.boundAuthorityStatus !== "active") {
    return {
      authorized: false,
      reason: "Organization does not have an active bound signing wallet.",
    };
  }
  if (input.signerWalletAddress !== input.boundWalletAddress) {
    return {
      authorized: false,
      reason: "Signer wallet does not match the organization's bound authority wallet.",
    };
  }

  const signatureValid = verifyWalletOwnershipSignature({
    walletAddress: input.signerWalletAddress,
    message: input.message,
    signatureBase58: input.signatureBase58,
  });

  if (!signatureValid) {
    return {
      authorized: false,
      reason: "Invalid Ed25519 signature for the bound authority wallet.",
    };
  }

  return {
    authorized: true,
    organizationPda: deriveOrganizationPdaAddress(input.organizationId),
  };
}
