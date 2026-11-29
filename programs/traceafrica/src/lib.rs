use anchor_lang::prelude::*;

pub mod constants;
pub mod errors;
pub mod events;
pub mod instructions;
pub mod state;

pub use instructions::*;
pub use state::{BatchLifecycleStatus, VerificationStatus};

declare_id!("79DUA4YxWhngxsBRxsohMGELofZsmibEbhYyJAs7Rvg9");

#[program]
pub mod traceafrica {
    use super::*;

    /// Create the platform config. Only the program upgrade authority may call this.
    pub fn initialize_platform(ctx: Context<InitializePlatform>, admin: Pubkey, fee_lamports: u64) -> Result<()> {
        instructions::initialize_platform::handle_initialize_platform(ctx, admin, fee_lamports)
    }

    /// Current admin proposes a new platform admin (two-step handover).
    pub fn propose_platform_admin(ctx: Context<PlatformAdminOnly>, proposed_admin: Pubkey) -> Result<()> {
        instructions::platform_admin::handle_propose_platform_admin(ctx, proposed_admin)
    }

    /// The proposed admin signs to accept the handover.
    pub fn accept_platform_admin(ctx: Context<AcceptPlatformAdmin>) -> Result<()> {
        instructions::platform_admin::handle_accept_platform_admin(ctx)
    }

    /// Admin pauses or unpauses new organization registrations.
    pub fn set_platform_paused(ctx: Context<PlatformAdminOnly>, is_paused: bool) -> Result<()> {
        instructions::platform_admin::handle_set_platform_paused(ctx, is_paused)
    }

    /// The organization's wallet registers itself as the organization authority.
    pub fn register_organization(
        ctx: Context<RegisterOrganization>,
        org_id: [u8; 16],
        settlement_wallet: Option<Pubkey>,
    ) -> Result<()> {
        instructions::register_organization::handle_register_organization(ctx, org_id, settlement_wallet)
    }

    /// An active organization's bound authority wallet commits a finalized batch on chain.
    pub fn register_batch(
        ctx: Context<RegisterBatch>,
        batch_id: [u8; 16],
        quantity_scaled: u64,
        unit: [u8; 8],
        record_hash: [u8; 32],
    ) -> Result<()> {
        instructions::register_batch::handle_register_batch(ctx, batch_id, quantity_scaled, unit, record_hash)
    }

    /// Admin records the platform verification decision on chain.
    pub fn set_organization_verification(
        ctx: Context<OrganizationAdminAction>,
        new_status: VerificationStatus,
    ) -> Result<()> {
        instructions::organization_admin::handle_set_organization_verification(ctx, new_status)
    }

    /// Admin suspends or reactivates an organization.
    pub fn set_organization_active(ctx: Context<OrganizationAdminAction>, is_active: bool) -> Result<()> {
        instructions::organization_admin::handle_set_organization_active(ctx, is_active)
    }

    /// Admin replaces an organization's authority (recovery / squatting resolution).
    pub fn admin_reassign_organization_authority(
        ctx: Context<OrganizationAdminAction>,
        new_authority: Pubkey,
        new_settlement_wallet: Option<Pubkey>,
    ) -> Result<()> {
        instructions::organization_admin::handle_admin_reassign_organization_authority(
            ctx,
            new_authority,
            new_settlement_wallet,
        )
    }
}
