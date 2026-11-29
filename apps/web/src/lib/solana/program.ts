import { BN, Program, type Provider } from "@anchor-lang/core";
import { type Connection, type PublicKey, SystemProgram, type TransactionInstruction } from "@solana/web3.js";
import { PROGRAM_ID } from "./config";
import idl from "./idl/traceafrica.json";
import type { Traceafrica } from "./idl/traceafrica";
import { batchPda, bytesToUuid, organizationPda, platformConfigPda, uuidToBytes } from "./pda";
import type { OffChainVerificationStatus } from "./wallet-authority";

// Typed access to the deployed TraceAfrica program. Reads need only a Connection;
// instructions are returned unsigned so the user's wallet (Phantom) signs them.

const VARIANTS = ["selfRegistered", "pendingReview", "verified", "rejected", "revoked"] as const;
type VerificationVariant = (typeof VARIANTS)[number];

const VARIANT_BY_OFFCHAIN: Record<OffChainVerificationStatus, VerificationVariant> = {
  unverified: "selfRegistered",
  pending: "pendingReview",
  verified: "verified",
  rejected: "rejected",
  revoked: "revoked",
};

type OnChainBatchVariant = "draft" | "available" | "transferPending" | "consumed";

const BATCH_LIFECYCLE_MAP: Record<OnChainBatchVariant, "draft" | "available" | "transfer_pending" | "consumed"> = {
  draft: "draft",
  available: "available",
  transferPending: "transfer_pending",
  consumed: "consumed",
};

export function traceAfricaProgram(connection: Connection): Program<Traceafrica> {
  return new Program<Traceafrica>(idl as Traceafrica, { connection } as Provider);
}

export type OnChainOrganization = {
  address: string;
  authority: string;
  settlementWallet: string;
  /** VerificationStatus Borsh index: 0 self-registered … 4 revoked. */
  verificationIndex: number;
  isActive: boolean;
  updatedAt: number;
};

export type OnChainBatch = {
  address: string;
  batchId: string;
  originatingOrg: string;
  currentCustodianOrg: string;
  currentCustodian: string;
  quantityScaled: bigint;
  unit: string;
  recordHashHex: string;
  lifecycleStatus: "draft" | "available" | "transfer_pending" | "consumed";
  isLocked: boolean;
  registeredAt: number;
  updatedAt: number;
};

function decodeAsciiUnit(unitBytes: readonly number[]): string {
  const bytes = Uint8Array.from(unitBytes);
  const end = bytes.indexOf(0);
  const slice = end === -1 ? bytes : bytes.subarray(0, end);
  return new TextDecoder().decode(slice);
}

function bytesToHex(bytes: readonly number[]): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Reads the organization's account from the chain, or null if it is not registered. */
export async function fetchOnChainOrganization(
  connection: Connection,
  organizationId: string,
): Promise<OnChainOrganization | null> {
  const address = organizationPda(organizationId, PROGRAM_ID);
  const account = await traceAfricaProgram(connection).account.organizationAccount.fetchNullable(address, "confirmed");
  if (!account) {
    return null;
  }
  const variant = Object.keys(account.verificationStatus)[0] as VerificationVariant;
  return {
    address: address.toBase58(),
    authority: account.authority.toBase58(),
    settlementWallet: account.settlementWallet.toBase58(),
    verificationIndex: VARIANTS.indexOf(variant),
    isActive: account.isActive,
    updatedAt: account.updatedAt.toNumber(),
  };
}

/** Reads a BatchAccount from Solana, or null if not yet registered. */
export async function fetchOnChainBatch(
  connection: Connection,
  batchId: string,
): Promise<OnChainBatch | null> {
  const address = batchPda(batchId, PROGRAM_ID);
  const account = await traceAfricaProgram(connection).account.batchAccount.fetchNullable(address, "confirmed");
  if (!account) {
    return null;
  }
  const variant = Object.keys(account.lifecycleStatus)[0] as OnChainBatchVariant;
  return {
    address: address.toBase58(),
    batchId: bytesToUuid(account.batchId),
    originatingOrg: bytesToUuid(account.originatingOrg),
    currentCustodianOrg: bytesToUuid(account.currentCustodianOrg),
    currentCustodian: account.currentCustodian.toBase58(),
    quantityScaled: BigInt(account.quantityScaled.toString()),
    unit: decodeAsciiUnit(account.unit),
    recordHashHex: bytesToHex(account.recordHash),
    lifecycleStatus: BATCH_LIFECYCLE_MAP[variant] ?? "available",
    isLocked: account.isLocked,
    registeredAt: account.registeredAt.toNumber(),
    updatedAt: account.updatedAt.toNumber(),
  };
}

/** The current platform admin wallet, or null if the platform is not initialized. */
export async function fetchPlatformAdmin(connection: Connection): Promise<string | null> {
  const config = await traceAfricaProgram(connection).account.platformConfig.fetchNullable(
    platformConfigPda(PROGRAM_ID),
    "confirmed",
  );
  return config ? config.admin.toBase58() : null;
}

/** `register_organization`, signed and paid by the organization's bound wallet. */
export function buildRegisterOrganizationIx(
  connection: Connection,
  authority: PublicKey,
  organizationId: string,
): Promise<TransactionInstruction> {
  return traceAfricaProgram(connection)
    .methods.registerOrganization(Array.from(uuidToBytes(organizationId)), null)
    .accountsStrict({
      platformConfig: platformConfigPda(PROGRAM_ID),
      organization: organizationPda(organizationId, PROGRAM_ID),
      authority,
      systemProgram: SystemProgram.programId,
    })
    .instruction();
}

/** `register_batch`, signed and paid by the organization's bound authority wallet. */
export function buildRegisterBatchIx(
  connection: Connection,
  authority: PublicKey,
  organizationId: string,
  batchId: string,
  quantityScaled: bigint,
  unitBytes: Uint8Array,
  recordHashBytes: Uint8Array,
): Promise<TransactionInstruction> {
  if (unitBytes.length !== 8) {
    throw new Error(`Expected 8 unit bytes, got ${unitBytes.length}`);
  }
  if (recordHashBytes.length !== 32) {
    throw new Error(`Expected 32 record hash bytes, got ${recordHashBytes.length}`);
  }
  return traceAfricaProgram(connection)
    .methods.registerBatch(
      Array.from(uuidToBytes(batchId)),
      new BN(quantityScaled.toString()),
      Array.from(unitBytes),
      Array.from(recordHashBytes),
    )
    .accountsStrict({
      platformConfig: platformConfigPda(PROGRAM_ID),
      organization: organizationPda(organizationId, PROGRAM_ID),
      batch: batchPda(batchId, PROGRAM_ID),
      authority,
      systemProgram: SystemProgram.programId,
    })
    .instruction();
}

/** `set_organization_verification`, signed by the platform admin wallet. */
export function buildSetOrganizationVerificationIx(
  connection: Connection,
  admin: PublicKey,
  organizationId: string,
  status: OffChainVerificationStatus,
): Promise<TransactionInstruction> {
  const newStatus = { [VARIANT_BY_OFFCHAIN[status]]: {} } as Parameters<
    Program<Traceafrica>["methods"]["setOrganizationVerification"]
  >[0];
  return traceAfricaProgram(connection)
    .methods.setOrganizationVerification(newStatus)
    .accountsStrict({
      platformConfig: platformConfigPda(PROGRAM_ID),
      organization: organizationPda(organizationId, PROGRAM_ID),
      admin,
    })
    .instruction();
}
