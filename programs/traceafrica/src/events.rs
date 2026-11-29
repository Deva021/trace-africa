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

#[event]
pub struct BatchTransformed {
    pub output_batch_id: [u8; 16],
    pub parent_a: [u8; 16],
    pub parent_b: [u8; 16],
    pub organization: [u8; 16],
    pub authority: Pubkey,
    pub quantity_scaled: u64,
    pub record_hash: [u8; 32],
    pub timestamp: i64,
}

#[event]
pub struct CustodyTransferInitiated {
    pub batch_id: [u8; 16],
    pub from_org: [u8; 16],
    pub to_org: [u8; 16],
    pub sale: Pubkey,
    pub timestamp: i64,
}

#[event]
pub struct CustodyTransferAccepted {
    pub batch_id: [u8; 16],
    pub from_org: [u8; 16],
    pub to_org: [u8; 16],
    pub new_custodian: Pubkey,
    pub sale: Pubkey,
    pub timestamp: i64,
}

#[event]
pub struct CustodyTransferCancelled {
    pub batch_id: [u8; 16],
    pub cancelled_by: Pubkey,
    pub rejected_by_receiver: bool,
    pub timestamp: i64,
}

#[event]
pub struct SaleCreated {
    pub sale_id: [u8; 16],
    pub batch_id: [u8; 16],
    pub seller_org: [u8; 16],
    pub buyer_org: [u8; 16],
    pub price_lamports: u64,
    pub terms_hash: [u8; 32],
    pub timestamp: i64,
}

#[event]
pub struct SaleStatusChanged {
    pub sale_id: [u8; 16],
    pub status: crate::state::SaleStatus,
    pub actor: Pubkey,
    pub timestamp: i64,
}

#[event]
pub struct SalePaid {
    pub sale_id: [u8; 16],
    pub price_lamports: u64,
    pub paid_by: Pubkey,
    pub recipient: Pubkey,
    pub bank_attested: bool,
    pub payment_reference: [u8; 32],
    pub timestamp: i64,
}
