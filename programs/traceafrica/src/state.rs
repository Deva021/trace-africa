use anchor_lang::prelude::*;

// ============================================================================
// 1. PlatformConfig (Singleton PDA: [b"platform_config"])
// ============================================================================

#[account]
pub struct PlatformConfig {
    /// Platform administrator authority
    pub admin: Pubkey,
    /// Configurable verification or transaction fee in lamports
    pub fee_lamports: u64,
    /// Emergency pause switch
    pub is_paused: bool,
    /// PDA bump
    pub bump: u8,
    /// Timestamp of platform initialization
    pub created_at: i64,
}

impl PlatformConfig {
    pub const LEN: usize = 8 // discriminator
        + 32 // admin
        + 8  // fee_lamports
        + 1  // is_paused
        + 1  // bump
        + 8; // created_at
}

// ============================================================================
// 2. OrganizationAccount (PDA: [b"organization", org_id: [u8; 16]])
// ============================================================================

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, Default)]
pub enum VerificationStatus {
    #[default]
    SelfRegistered = 0,
    PendingReview = 1,
    Verified = 2,
    Rejected = 3,
    Revoked = 4,
}

#[account]
pub struct OrganizationAccount {
    /// 16-byte UUID matching Supabase organizations.id
    pub org_id: [u8; 16],
    /// Designated Solana signing authority wallet
    pub authority: Pubkey,
    /// Destination wallet for sales proceeds and commercial settlements
    pub settlement_wallet: Pubkey,
    /// Platform verification status:
    /// 0 = self_registered, 1 = pending_review, 2 = verified, 3 = rejected, 4 = revoked
    pub verification_status: u8,
    /// Suspension / active status
    pub is_active: bool,
    /// Timestamp when registered on-chain
    pub registered_at: i64,
    /// Timestamp when last updated
    pub updated_at: i64,
    /// PDA bump
    pub bump: u8,
}

impl OrganizationAccount {
    pub const LEN: usize = 8 // discriminator
        + 16 // org_id
        + 32 // authority
        + 32 // settlement_wallet
        + 1  // verification_status
        + 1  // is_active
        + 8  // registered_at
        + 8  // updated_at
        + 1  // bump
        + 32; // reserved padding for future lifecycle upgrades
}

// ============================================================================
// Logical Account Layouts for TraceAfrica (Section 13 of Blueprint)
// These define the canonical shapes implemented across Phases 1-3.
// ============================================================================

/// BatchAccount: ID, originating org, current custodian, exact quantity/unit,
/// lifecycle flags and record commitment (implemented in Phase 2 / T2.2).
#[account]
#[derive(Default)]
pub struct BatchAccount {
    pub batch_id: [u8; 16],
    pub originating_org: [u8; 16],
    pub current_custodian: Pubkey,
    pub quantity: u64,
    pub unit: [u8; 8],
    pub record_hash: [u8; 32],
    pub lifecycle_status: u8,
    pub is_locked: bool,
    pub bump: u8,
}

/// TransformationAccount: Exactly two input batch IDs, output batch ID, quantities,
/// transform hash and immutable link (implemented in Phase 2 / T2.3).
#[account]
#[derive(Default)]
pub struct TransformationAccount {
    pub input_a_id: [u8; 16],
    pub input_b_id: [u8; 16],
    pub output_batch_id: [u8; 16],
    pub output_quantity: u64,
    pub recorded_loss: u64,
    pub transform_hash: [u8; 32],
    pub timestamp: i64,
    pub bump: u8,
}

/// TransferAccount: Current and intended custodians, state, associated sale, approval history
/// (implemented in Phase 2 / T2.5).
#[account]
#[derive(Default)]
pub struct TransferAccount {
    pub batch_id: [u8; 16],
    pub initiator: Pubkey,
    pub recipient: Pubkey,
    pub status: u8,
    pub associated_sale: Option<Pubkey>,
    pub initiated_at: i64,
    pub resolved_at: Option<i64>,
    pub bump: u8,
}

/// SaleAccount: Seller, buyer, batch, accepted terms hash, selected payment pathway,
/// exact amount, paid status (implemented in Phase 2 / T2.6 & Phase 3 / T3.1).
#[account]
#[derive(Default)]
pub struct SaleAccount {
    pub sale_id: [u8; 16],
    pub batch_id: [u8; 16],
    pub seller: Pubkey,
    pub buyer: Pubkey,
    pub settlement_wallet: Pubkey,
    pub terms_hash: [u8; 32],
    pub price_lamports: u64,
    pub payment_pathway: u8, // 0 = SOL, 1 = Bank Attestation
    pub is_paid: bool,
    pub paid_at: Option<i64>,
    pub bump: u8,
}

/// RevisionAccount: Append-only commitment and reason reference for corrected records
/// (implemented in Phase 2 / T2.4).
#[account]
#[derive(Default)]
pub struct RevisionAccount {
    pub target_id: [u8; 16],
    pub revision_number: u32,
    pub author: Pubkey,
    pub revision_hash: [u8; 32],
    pub timestamp: i64,
    pub bump: u8,
}
