export type AppSurface = "public" | "organization" | "admin";

export type OrgRole = "owner" | "editor" | "viewer";

export type OrganizationVerificationStatus =
  | "self_registered"
  | "pending_review"
  | "verified"
  | "rejected"
  | "revoked";

export type VerificationLevel =
  | "self_registered"
  | "platform_verified"
  | "cryptographically_verified"
  | "independently_supported";

export type BatchLifecycleStatus =
  | "draft"
  | "available"
  | "transfer_pending"
  | "consumed";

export type PassportVisibility = "private" | "public";

export type ChainOperationLifecycleState =
  | "preparing"
  | "awaiting_wallet"
  | "submitted"
  | "finalized"
  | "syncing"
  | "confirmed"
  | "failed"
  | "rejected"
  | "unresolved";

export type AppErrorCode =
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "BATCH_NOT_AVAILABLE"
  | "UNAUTHORIZED_WALLET"
  | "SALE_ALREADY_PAID"
  | "VALIDATION_ERROR"
  | "CHAIN_SYNC_PENDING"
  | "RATE_LIMITED"
  | "INTERNAL_ERROR";

export interface TypedActionError {
  code: AppErrorCode;
  message: string;
  retryable?: boolean;
}

export interface OrganizationSummary {
  id: string;
  name: string;
  role: OrgRole;
  verificationStatus: OrganizationVerificationStatus;
}

export interface WalletConnectionSummary {
  state: "unlinked" | "connected" | "unauthorized_mismatch";
  publicKey?: string;
  label?: string;
}

export interface NavigationItem {
  id: string;
  label: string;
  href: string;
  badge?: string;
  disabled?: boolean;
}
