import { BN, Program, type Provider } from "@anchor-lang/core";
import { type Connection, PublicKey, SystemProgram, type TransactionInstruction } from "@solana/web3.js";
import { PROGRAM_ID } from "./config";
import idl from "./idl/traceafrica.json";
import type { Traceafrica } from "./idl/traceafrica";
import { batchPda, bytesToUuid, organizationPda, platformConfigPda, salePda, transferPda, uuidToBytes } from "./pda";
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
  /** Transformation parents (null for source lots). */
  parentBatchIds: [string, string] | null;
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
    parentBatchIds: account.parentA.every((b) => b === 0)
      ? null
      : [bytesToUuid(account.parentA), bytesToUuid(account.parentB)],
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

/** `admin_reassign_organization_authority`, signed by the platform admin wallet. */
export function buildAdminReassignOrganizationAuthorityIx(
  connection: Connection,
  admin: PublicKey,
  organizationId: string,
  newAuthority: PublicKey,
  newSettlementWallet: PublicKey | null = null,
): Promise<TransactionInstruction> {
  return traceAfricaProgram(connection)
    .methods.adminReassignOrganizationAuthority(newAuthority, newSettlementWallet)
    .accountsStrict({
      platformConfig: platformConfigPda(PROGRAM_ID),
      organization: organizationPda(organizationId, PROGRAM_ID),
      admin,
    })
    .instruction();
}

// ---------------------------------------------------------------------------
// T2.3 – T3.3: transformation, custody, sales, payments
// ---------------------------------------------------------------------------

const NONE = null as unknown as PublicKey;

export type OnChainTransfer = {
  address: string;
  batchId: string;
  fromOrg: string;
  toOrg: string;
  fromAuthority: string;
  /** Sale account address, or null for a non-sale transfer. */
  sale: string | null;
  createdAt: number;
};

export type OnChainSaleStatus = "proposed" | "accepted" | "paid" | "completed" | "cancelled";

export type OnChainSale = {
  address: string;
  saleId: string;
  batchId: string;
  sellerOrg: string;
  buyerOrg: string;
  sellerSettlement: string;
  priceLamports: bigint;
  paymentMethod: "sol" | "bank";
  termsHashHex: string;
  status: OnChainSaleStatus;
  paymentReferenceHex: string;
  paidBy: string | null;
  paidAt: number;
};

export async function fetchOnChainTransfer(connection: Connection, batchId: string): Promise<OnChainTransfer | null> {
  const address = transferPda(batchId, PROGRAM_ID);
  const t = await traceAfricaProgram(connection).account.custodyTransfer.fetchNullable(address, "confirmed");
  if (!t) return null;
  return {
    address: address.toBase58(),
    batchId: bytesToUuid(t.batchId),
    fromOrg: bytesToUuid(t.fromOrg),
    toOrg: bytesToUuid(t.toOrg),
    fromAuthority: t.fromAuthority.toBase58(),
    sale: t.sale.equals(PublicKey.default) ? null : t.sale.toBase58(),
    createdAt: t.createdAt.toNumber(),
  };
}

export async function fetchOnChainSale(connection: Connection, saleId: string): Promise<OnChainSale | null> {
  const address = salePda(saleId, PROGRAM_ID);
  const s = await traceAfricaProgram(connection).account.saleAccount.fetchNullable(address, "confirmed");
  if (!s) return null;
  return {
    address: address.toBase58(),
    saleId: bytesToUuid(s.saleId),
    batchId: bytesToUuid(s.batchId),
    sellerOrg: bytesToUuid(s.sellerOrg),
    buyerOrg: bytesToUuid(s.buyerOrg),
    sellerSettlement: s.sellerSettlement.toBase58(),
    priceLamports: BigInt(s.priceLamports.toString()),
    paymentMethod: "sol" in s.paymentMethod ? "sol" : "bank",
    termsHashHex: bytesToHex(s.termsHash),
    status: Object.keys(s.status)[0] as OnChainSaleStatus,
    paymentReferenceHex: bytesToHex(s.paymentReference),
    paidBy: s.paidBy.equals(PublicKey.default) ? null : s.paidBy.toBase58(),
    paidAt: s.paidAt.toNumber(),
  };
}

/** `transform_batches`: consumes two inputs and registers the output in one transaction. */
export function buildTransformBatchesIx(
  connection: Connection,
  authority: PublicKey,
  organizationId: string,
  parentA: string,
  parentB: string,
  outputBatchId: string,
  quantityScaled: bigint,
  unitBytes: Uint8Array,
  recordHashBytes: Uint8Array,
): Promise<TransactionInstruction> {
  return traceAfricaProgram(connection)
    .methods.transformBatches(
      Array.from(uuidToBytes(outputBatchId)),
      new BN(quantityScaled.toString()),
      Array.from(unitBytes),
      Array.from(recordHashBytes),
    )
    .accountsStrict({
      platformConfig: platformConfigPda(PROGRAM_ID),
      organization: organizationPda(organizationId, PROGRAM_ID),
      inputA: batchPda(parentA, PROGRAM_ID),
      inputB: batchPda(parentB, PROGRAM_ID),
      output: batchPda(outputBatchId, PROGRAM_ID),
      authority,
      systemProgram: SystemProgram.programId,
    })
    .instruction();
}

export function buildInitiateTransferIx(
  connection: Connection,
  authority: PublicKey,
  fromOrgId: string,
  toOrgId: string,
  batchId: string,
  saleId: string | null,
): Promise<TransactionInstruction> {
  return traceAfricaProgram(connection)
    .methods.initiateTransfer()
    .accountsStrict({
      platformConfig: platformConfigPda(PROGRAM_ID),
      fromOrg: organizationPda(fromOrgId, PROGRAM_ID),
      toOrg: organizationPda(toOrgId, PROGRAM_ID),
      batch: batchPda(batchId, PROGRAM_ID),
      transfer: transferPda(batchId, PROGRAM_ID),
      sale: saleId ? salePda(saleId, PROGRAM_ID) : NONE,
      authority,
      systemProgram: SystemProgram.programId,
    })
    .instruction();
}

export function buildAcceptTransferIx(
  connection: Connection,
  authority: PublicKey,
  toOrgId: string,
  batchId: string,
  fromAuthority: string,
  saleAddress: string | null,
): Promise<TransactionInstruction> {
  return traceAfricaProgram(connection)
    .methods.acceptTransfer()
    .accountsStrict({
      toOrg: organizationPda(toOrgId, PROGRAM_ID),
      batch: batchPda(batchId, PROGRAM_ID),
      transfer: transferPda(batchId, PROGRAM_ID),
      fromAuthority: new PublicKey(fromAuthority),
      sale: saleAddress ? new PublicKey(saleAddress) : NONE,
      authority,
    })
    .instruction();
}

export function buildCancelTransferIx(
  connection: Connection,
  authority: PublicKey,
  partyOrgId: string,
  batchId: string,
  fromAuthority: string,
): Promise<TransactionInstruction> {
  return traceAfricaProgram(connection)
    .methods.cancelTransfer()
    .accountsStrict({
      partyOrg: organizationPda(partyOrgId, PROGRAM_ID),
      batch: batchPda(batchId, PROGRAM_ID),
      transfer: transferPda(batchId, PROGRAM_ID),
      fromAuthority: new PublicKey(fromAuthority),
      authority,
    })
    .instruction();
}

export function buildCreateSaleIx(
  connection: Connection,
  authority: PublicKey,
  sellerOrgId: string,
  buyerOrgId: string,
  batchId: string,
  saleId: string,
  priceLamports: bigint,
  method: "sol" | "bank",
  termsHashBytes: Uint8Array,
): Promise<TransactionInstruction> {
  return traceAfricaProgram(connection)
    .methods.createSale(
      Array.from(uuidToBytes(saleId)),
      new BN(priceLamports.toString()),
      (method === "sol" ? { sol: {} } : { bank: {} }) as never,
      Array.from(termsHashBytes),
    )
    .accountsStrict({
      platformConfig: platformConfigPda(PROGRAM_ID),
      sellerOrg: organizationPda(sellerOrgId, PROGRAM_ID),
      buyerOrg: organizationPda(buyerOrgId, PROGRAM_ID),
      batch: batchPda(batchId, PROGRAM_ID),
      sale: salePda(saleId, PROGRAM_ID),
      authority,
      systemProgram: SystemProgram.programId,
    })
    .instruction();
}

export function buildAcceptSaleIx(
  connection: Connection,
  authority: PublicKey,
  buyerOrgId: string,
  saleId: string,
  priceLamports: bigint,
  termsHashBytes: Uint8Array,
): Promise<TransactionInstruction> {
  return traceAfricaProgram(connection)
    .methods.acceptSale(new BN(priceLamports.toString()), Array.from(termsHashBytes))
    .accountsStrict({
      buyerOrg: organizationPda(buyerOrgId, PROGRAM_ID),
      sale: salePda(saleId, PROGRAM_ID),
      authority,
    })
    .instruction();
}

export function buildCancelSaleIx(
  connection: Connection,
  authority: PublicKey,
  partyOrgId: string,
  saleId: string,
  batchId: string,
): Promise<TransactionInstruction> {
  return traceAfricaProgram(connection)
    .methods.cancelSale()
    .accountsStrict({
      partyOrg: organizationPda(partyOrgId, PROGRAM_ID),
      sale: salePda(saleId, PROGRAM_ID),
      batch: batchPda(batchId, PROGRAM_ID),
      authority,
    })
    .instruction();
}

export function buildPaySaleSolIx(
  connection: Connection,
  authority: PublicKey,
  buyerOrgId: string,
  saleId: string,
  sellerSettlement: string,
): Promise<TransactionInstruction> {
  return traceAfricaProgram(connection)
    .methods.paySaleSol()
    .accountsStrict({
      buyerOrg: organizationPda(buyerOrgId, PROGRAM_ID),
      sale: salePda(saleId, PROGRAM_ID),
      sellerSettlement: new PublicKey(sellerSettlement),
      authority,
      systemProgram: SystemProgram.programId,
    })
    .instruction();
}

export function buildAttestBankPaymentIx(
  connection: Connection,
  admin: PublicKey,
  saleId: string,
  termsHashBytes: Uint8Array,
  paymentReferenceBytes: Uint8Array,
): Promise<TransactionInstruction> {
  return traceAfricaProgram(connection)
    .methods.attestBankPayment(Array.from(termsHashBytes), Array.from(paymentReferenceBytes))
    .accountsStrict({ platformConfig: platformConfigPda(PROGRAM_ID), sale: salePda(saleId, PROGRAM_ID), admin })
    .instruction();
}
