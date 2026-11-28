import type { OnChainVerificationStatus } from "./constants";

export interface PlatformConfigAccount {
  admin: string;
  feeLamports: bigint;
  isPaused: boolean;
  bump: number;
  createdAt: number;
}

export interface OnChainOrganizationAccount {
  orgId: string;
  authority: string;
  settlementWallet: string;
  verificationStatus: OnChainVerificationStatus;
  isActive: boolean;
  registeredAt: number;
  updatedAt: number;
  bump: number;
}
