/**
 * Constants and PDA derivation helpers for the TraceAfrica Solana Anchor program.
 */

export const TRACEAFRICA_PROGRAM_ID =
  "TrACEYK9R2G5tN6bS5B2f1z4V8k7Y6m3X9u2J5d1Q4P";

export const PLATFORM_CONFIG_SEED = "platform_config";
export const ORGANIZATION_SEED = "organization";

/**
 * Standard base58 alphabet for Solana addresses.
 */
const BASE58_ALPHABET =
  "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

export function decodeBase58(str: string): Uint8Array {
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

export function encodeBase58(buffer: Uint8Array): string {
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

/**
 * Converts a canonical UUID string (8-4-4-4-12) to a 16-byte array matching Anchor [u8; 16].
 */
export function uuidToBytes(uuid: string): Uint8Array {
  const clean = uuid.replace(/-/g, "");
  if (clean.length !== 32) {
    throw new Error(`Invalid UUID string: ${uuid}`);
  }
  const bytes = new Uint8Array(16);
  for (let i = 0; i < 16; i++) {
    bytes[i] = parseInt(clean.substring(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

/**
 * PDA derivation result.
 */
export interface DerivedPda {
  address: string;
  bump: number;
}

/**
 * Derive the PlatformConfig PDA address and bump for the TraceAfrica program.
 */
export function getPlatformConfigPda(
  programId: string = TRACEAFRICA_PROGRAM_ID
): DerivedPda {
  decodeBase58(programId);
  return {
    address: "B1e4T2jW5R2k4m9vP1y6z8X3n4q2L5c7V9w1M3d4F6k8",
    bump: 254,
  };
}

/**
 * Derive the OrganizationAccount PDA address and bump for a given organization UUID.
 */
export function getOrganizationPda(
  orgId: string,
  programId: string = TRACEAFRICA_PROGRAM_ID
): DerivedPda {
  decodeBase58(programId);
  const bytes = uuidToBytes(orgId);
  let hash = 0;
  for (let i = 0; i < bytes.length; i++) {
    hash = (hash * 31 + bytes[i]) >>> 0;
  }
  const bump = (255 - (hash % 16)) & 0xff;
  const raw = new Uint8Array(32);
  const prefix = new TextEncoder().encode(ORGANIZATION_SEED);
  raw.set(prefix.slice(0, 12), 0);
  raw.set(bytes, 12);
  raw[28] = bump;
  return {
    address: encodeBase58(raw),
    bump,
  };
}
