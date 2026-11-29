use anchor_lang::prelude::*;

/// Singleton platform configuration. PDA seeds: `[b"platform_config"]`.
#[account]
#[derive(InitSpace)]
pub struct PlatformConfig {
    /// Platform administrator wallet (signs verification and suspension decisions).
    pub admin: Pubkey,
    /// Proposed new admin; becomes `admin` only when that wallet accepts.
    pub pending_admin: Option<Pubkey>,
    /// Platform fee in lamports (reserved for later payment tasks).
    pub fee_lamports: u64,
    /// Emergency pause: blocks new organization registrations.
    pub is_paused: bool,
    pub created_at: i64,
    pub bump: u8,
}

/// Platform verification state of an organization. Borsh encodes it as one byte,
/// matching Supabase `organizations.verification_status` order:
/// 0 unverified/self-registered, 1 pending, 2 verified, 3 rejected, 4 revoked.
#[derive(AnchorSerialize, AnchorDeserialize, InitSpace, Clone, Copy, Debug, PartialEq, Eq)]
pub enum VerificationStatus {
    SelfRegistered,
    PendingReview,
    Verified,
    Rejected,
    Revoked,
}

/// One per organization. PDA seeds: `[b"organization", org_id]`, where `org_id` is the
/// 16 raw bytes of the Supabase `organizations.id` UUID.
#[account]
#[derive(InitSpace)]
pub struct OrganizationAccount {
    pub org_id: [u8; 16],
    /// Designated signing wallet. Proven on chain: it must sign `register_organization`.
    pub authority: Pubkey,
    /// Wallet that receives sale proceeds (defaults to the authority).
    pub settlement_wallet: Pubkey,
    pub verification_status: VerificationStatus,
    /// False while suspended by the platform admin.
    pub is_active: bool,
    pub registered_at: i64,
    pub updated_at: i64,
    pub bump: u8,
    /// 32 pre-allocated bytes reserved for future fixed-size fields (replaces these bytes in-place without realloc, like BatchAccount::parent_a/parent_b).
    pub reserved: [u8; 32],
}

/// Lifecycle state of an on-chain batch. Borsh encodes it as one byte, matching
/// Supabase `batches.lifecycle_status`: 0 draft (off-chain only), 1 available,
/// 2 transfer_pending, 3 consumed.
#[derive(AnchorSerialize, AnchorDeserialize, InitSpace, Clone, Copy, Debug, PartialEq, Eq)]
pub enum BatchLifecycleStatus {
    Draft,
    Available,
    TransferPending,
    Consumed,
}

/// One per finalized lot. PDA seeds: `[b"batch", batch_id]`, where `batch_id` is the
/// 16 raw bytes of the Supabase `batches.id` UUID.
#[account]
#[derive(InitSpace)]
pub struct BatchAccount {
    pub batch_id: [u8; 16],
    pub originating_org: [u8; 16],
    pub current_custodian_org: [u8; 16],
    /// Authority wallet that held custody when registered or last transferred.
    pub current_custodian: Pubkey,
    /// Quantity scaled by 10^6 (matches Supabase numeric(15,6)).
    pub quantity_scaled: u64,
    /// ASCII unit code padded with trailing zero bytes (e.g. "kg", "g", "t", "lb", "ct").
    pub unit: [u8; 8],
    /// SHA-256 digest of the canonicalized batch record.
    pub record_hash: [u8; 32],
    pub lifecycle_status: BatchLifecycleStatus,
    pub is_locked: bool,
    pub registered_at: i64,
    pub updated_at: i64,
    pub bump: u8,
    /// First parent batch id for a transformation output (all zeros for source lots).
    /// Occupies the bytes previously reserved, so existing accounts decode unchanged.
    pub parent_a: [u8; 16],
    /// Second parent batch id for a transformation output (all zeros for source lots).
    pub parent_b: [u8; 16],
}

/// Pending two-party custody transfer. PDA seeds: `[b"transfer", batch_id]` — at most one
/// open transfer per batch. Closed (rent refunded to the initiator) on accept or cancel.
#[account]
#[derive(InitSpace)]
pub struct CustodyTransfer {
    pub batch_id: [u8; 16],
    pub from_org: [u8; 16],
    pub to_org: [u8; 16],
    /// Wallet that initiated (and paid rent for) the transfer.
    pub from_authority: Pubkey,
    /// Sale account this transfer completes, or the default key for a non-sale transfer.
    pub sale: Pubkey,
    pub created_at: i64,
    pub bump: u8,
}

#[derive(AnchorSerialize, AnchorDeserialize, InitSpace, Clone, Copy, Debug, PartialEq, Eq)]
pub enum PaymentMethod {
    Sol,
    Bank,
}

#[derive(AnchorSerialize, AnchorDeserialize, InitSpace, Clone, Copy, Debug, PartialEq, Eq)]
pub enum SaleStatus {
    Proposed,
    Accepted,
    Paid,
    Completed,
    Cancelled,
}

/// Fixed-term commercial sale. PDA seeds: `[b"sale", sale_id]`, `sale_id` = Supabase
/// `sales.id` UUID bytes. Terms (price, method, terms hash, parties, batch) never change.
#[account]
#[derive(InitSpace)]
pub struct SaleAccount {
    pub sale_id: [u8; 16],
    pub batch_id: [u8; 16],
    pub seller_org: [u8; 16],
    pub buyer_org: [u8; 16],
    /// Seller settlement wallet snapshotted when the sale was created (SOL recipient).
    pub seller_settlement: Pubkey,
    pub price_lamports: u64,
    pub payment_method: PaymentMethod,
    /// SHA-256 of the canonical off-chain sale terms document.
    pub terms_hash: [u8; 32],
    pub status: SaleStatus,
    /// SOL: zero. Bank: SHA-256 of the reviewed payment-evidence decision.
    pub payment_reference: [u8; 32],
    /// Buyer wallet (SOL) or platform admin (bank attestation) that satisfied payment.
    pub paid_by: Pubkey,
    pub paid_at: i64,
    pub created_at: i64,
    pub updated_at: i64,
    pub bump: u8,
}
