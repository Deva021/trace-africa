import { PublicKey } from "@solana/web3.js";

// Program Derived Addresses for the TraceAfrica program. These mirror the seeds in
// programs/traceafrica/src/constants.rs. The program id is a parameter so this module
// stays importable from plain Node tests; app code passes PROGRAM_ID from ./config.

export const PLATFORM_CONFIG_SEED = "platform_config";
export const ORGANIZATION_SEED = "organization";
export const BATCH_SEED = "batch";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const encoder = new TextEncoder();

/** The 16 raw bytes of a UUID, as stored in OrganizationAccount.org_id and BatchAccount.batch_id. */
export function uuidToBytes(uuid: string): Uint8Array {
  if (!UUID_RE.test(uuid)) {
    throw new Error(`Invalid UUID: ${uuid}`);
  }
  const hex = uuid.replace(/-/g, "");
  return Uint8Array.from({ length: 16 }, (_, i) => parseInt(hex.slice(i * 2, i * 2 + 2), 16));
}

/** Converts 16 raw UUID bytes from an on-chain account back into a canonical lowercase UUID string. */
export function bytesToUuid(bytes: Uint8Array | readonly number[]): string {
  if (bytes.length !== 16) {
    throw new Error(`Expected 16 UUID bytes, got ${bytes.length}`);
  }
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function platformConfigPda(programId: PublicKey): PublicKey {
  return PublicKey.findProgramAddressSync([encoder.encode(PLATFORM_CONFIG_SEED)], programId)[0];
}

export function organizationPda(organizationId: string, programId: PublicKey): PublicKey {
  return PublicKey.findProgramAddressSync([encoder.encode(ORGANIZATION_SEED), uuidToBytes(organizationId)], programId)[0];
}

export function batchPda(batchId: string, programId: PublicKey): PublicKey {
  return PublicKey.findProgramAddressSync([encoder.encode(BATCH_SEED), uuidToBytes(batchId)], programId)[0];
}

export const TRANSFER_SEED = "transfer";
export const SALE_SEED = "sale";

export function transferPda(batchId: string, programId: PublicKey): PublicKey {
  return PublicKey.findProgramAddressSync([encoder.encode(TRANSFER_SEED), uuidToBytes(batchId)], programId)[0];
}

export function salePda(saleId: string, programId: PublicKey): PublicKey {
  return PublicKey.findProgramAddressSync([encoder.encode(SALE_SEED), uuidToBytes(saleId)], programId)[0];
}
