use anchor_lang::prelude::*;

pub mod constants;
pub mod errors;
pub mod events;
pub mod instructions;
pub mod state;

use instructions::*;

declare_id!("TrACEYK9R2G5tN6bS5B2f1z4V8k7Y6m3X9u2J5d1Q4P");

#[program]
pub mod traceafrica {
    use super::*;

    /// Initialize the TraceAfrica platform configuration (admin, fee, state)
    pub fn initialize_platform(
        ctx: Context<InitializePlatform>,
        admin: Pubkey,
        fee_lamports: u64,
    ) -> Result<()> {
        instructions::initialize_platform::handler(ctx, admin, fee_lamports)
    }

    /// Update the platform admin authority (callable only by current admin)
    pub fn update_platform_admin(
        ctx: Context<UpdatePlatformAdmin>,
        new_admin: Pubkey,
    ) -> Result<()> {
        instructions::update_platform_admin::handler(ctx, new_admin)
    }

    /// Set platform emergency pause status (callable only by admin)
    pub fn set_platform_paused(
        ctx: Context<SetPlatformPaused>,
        is_paused: bool,
    ) -> Result<()> {
        instructions::set_platform_paused::handler(ctx, is_paused)
    }

    /// Register an organization's designated Solana signing wallet and optional settlement wallet
    pub fn register_organization(
        ctx: Context<RegisterOrganization>,
        org_id: [u8; 16],
        authority: Pubkey,
        settlement_wallet: Option<Pubkey>,
    ) -> Result<()> {
        instructions::register_organization::handler(ctx, org_id, authority, settlement_wallet)
    }

    /// Update an organization's designated signing authority (requires current authority to sign)
    pub fn update_organization_authority(
        ctx: Context<UpdateOrganizationAuthority>,
        new_authority: Pubkey,
    ) -> Result<()> {
        instructions::update_organization_authority::handler(ctx, new_authority)
    }

    /// Update organization verification status on-chain (callable only by platform admin, matching SRS Section 13)
    pub fn set_organization_verification(
        ctx: Context<SetOrganizationVerification>,
        new_status: u8,
    ) -> Result<()> {
        instructions::set_organization_verification::handler(ctx, new_status)
    }

    /// Alias for verify_organization (backwards-compatible with initial foundation)
    pub fn verify_organization(
        ctx: Context<VerifyOrganization>,
        new_status: u8,
    ) -> Result<()> {
        instructions::verify_organization::handler(ctx, new_status)
    }

    /// Set organization active/suspended status (callable by admin or authority)
    pub fn set_organization_active(
        ctx: Context<SetOrganizationActive>,
        is_active: bool,
    ) -> Result<()> {
        instructions::set_organization_active::handler(ctx, is_active)
    }
}
