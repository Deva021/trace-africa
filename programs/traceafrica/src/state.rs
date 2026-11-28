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
    /// Reserved for future fields without a realloc.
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
    /// Reserved for future fields without a realloc.
    pub reserved: [u8; 32],
}
