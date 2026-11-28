use anchor_lang::prelude::*;

#[event]
pub struct PlatformInitialized {
    pub admin: Pubkey,
    pub fee_lamports: u64,
    pub timestamp: i64,
}

#[event]
pub struct PlatformAdminUpdated {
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
    pub registered_at: i64,
}

#[event]
pub struct OrganizationAuthorityUpdated {
    pub org_id: [u8; 16],
    pub old_authority: Pubkey,
    pub new_authority: Pubkey,
    pub timestamp: i64,
}

#[event]
pub struct OrganizationStatusUpdated {
    pub org_id: [u8; 16],
    pub new_status: u8,
    pub timestamp: i64,
}

#[event]
pub struct OrganizationActiveToggled {
    pub org_id: [u8; 16],
    pub is_active: bool,
    pub timestamp: i64,
}
