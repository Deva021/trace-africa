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
