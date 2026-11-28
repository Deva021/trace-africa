import { PublicKey } from "@solana/web3.js";

// Program Derived Addresses for the TraceAfrica program. These mirror the seeds in
// programs/traceafrica/src/constants.rs. The program id is a parameter so this module
// stays importable from plain Node tests; app code passes PROGRAM_ID from ./config.

export const PLATFORM_CONFIG_SEED = "platform_config";
export const ORGANIZATION_SEED = "organization";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const encoder = new TextEncoder();

/** The 16 raw bytes of a UUID, as stored in OrganizationAccount.org_id. */
export function uuidToBytes(uuid: string): Uint8Array {
  if (!UUID_RE.test(uuid)) {
    throw new Error(`Invalid UUID: ${uuid}`);
  }
  const hex = uuid.replace(/-/g, "");
  return Uint8Array.from({ length: 16 }, (_, i) => parseInt(hex.slice(i * 2, i * 2 + 2), 16));
}

export function platformConfigPda(programId: PublicKey): PublicKey {
  return PublicKey.findProgramAddressSync([encoder.encode(PLATFORM_CONFIG_SEED)], programId)[0];
}

export function organizationPda(organizationId: string, programId: PublicKey): PublicKey {
  return PublicKey.findProgramAddressSync([encoder.encode(ORGANIZATION_SEED), uuidToBytes(organizationId)], programId)[0];
}
