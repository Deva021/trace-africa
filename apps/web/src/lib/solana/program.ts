import { Program, type Provider } from "@anchor-lang/core";
import { type Connection, type PublicKey, SystemProgram, type TransactionInstruction } from "@solana/web3.js";
import { PROGRAM_ID } from "./config";
import idl from "./idl/traceafrica.json";
import type { Traceafrica } from "./idl/traceafrica";
import { organizationPda, platformConfigPda, uuidToBytes } from "./pda";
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
