use anchor_lang::prelude::*;

use crate::state::VerificationStatus;

#[event]
pub struct PlatformInitialized {
    pub admin: Pubkey,
    pub fee_lamports: u64,
    pub timestamp: i64,
}

#[event]
pub struct PlatformAdminProposed {
    pub admin: Pubkey,
    pub proposed_admin: Pubkey,
    pub timestamp: i64,
}

#[event]
pub struct PlatformAdminAccepted {
    pub old_admin: Pubkey,
    pub new_admin: Pubkey,
    pub timestamp: i64,
}

#[event]
pub struct PlatformPauseToggled {
    pub is_paused: bool,
    pub timestamp: i64,
}

#[event]
pub struct OrganizationRegistered {
    pub org_id: [u8; 16],
    pub authority: Pubkey,
    pub settlement_wallet: Pubkey,
    pub timestamp: i64,
}

#[event]
pub struct OrganizationVerificationUpdated {
    pub org_id: [u8; 16],
    pub previous_status: VerificationStatus,
    pub new_status: VerificationStatus,
    pub timestamp: i64,
}

#[event]
pub struct OrganizationActiveToggled {
    pub org_id: [u8; 16],
    pub is_active: bool,
    pub timestamp: i64,
}

#[event]
pub struct OrganizationAuthorityReassigned {
    pub org_id: [u8; 16],
    pub old_authority: Pubkey,
    pub new_authority: Pubkey,
    pub settlement_wallet: Pubkey,
    pub timestamp: i64,
}

#[event]
pub struct BatchRegistered {
    pub batch_id: [u8; 16],
    pub originating_org: [u8; 16],
    pub authority: Pubkey,
    pub quantity_scaled: u64,
    pub unit: [u8; 8],
    pub record_hash: [u8; 32],
    pub timestamp: i64,
}
