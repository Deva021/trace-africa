use anchor_lang::prelude::*;

use crate::constants::{ORGANIZATION_SEED, PLATFORM_CONFIG_SEED};
use crate::errors::TraceAfricaError;
use crate::events::{OrganizationActiveToggled, OrganizationAuthorityReassigned, OrganizationVerificationUpdated};
use crate::state::{OrganizationAccount, PlatformConfig, VerificationStatus};

/// Accounts for platform-admin decisions about one organization. Organization
/// authorities cannot use these: verification, suspension and authority recovery are
/// platform decisions recorded off chain in admin_audit_logs as well.
#[derive(Accounts)]
pub struct OrganizationAdminAction<'info> {
    #[account(
        seeds = [PLATFORM_CONFIG_SEED],
        bump = platform_config.bump,
        has_one = admin @ TraceAfricaError::Unauthorized
    )]
    pub platform_config: Account<'info, PlatformConfig>,

    #[account(
        mut,
        seeds = [ORGANIZATION_SEED, organization.org_id.as_ref()],
        bump = organization.bump
    )]
    pub organization: Account<'info, OrganizationAccount>,

    pub admin: Signer<'info>,
}

pub fn handle_set_organization_verification(
    ctx: Context<OrganizationAdminAction>,
    new_status: VerificationStatus,
) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let org = &mut ctx.accounts.organization;
    let previous_status = org.verification_status;
    org.verification_status = new_status;
    org.updated_at = now;
    emit!(OrganizationVerificationUpdated { org_id: org.org_id, previous_status, new_status, timestamp: now });
    Ok(())
}

/// Suspend (false) or reactivate (true). Admin only: an organization cannot lift its
/// own suspension.
pub fn handle_set_organization_active(ctx: Context<OrganizationAdminAction>, is_active: bool) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let org = &mut ctx.accounts.organization;
    org.is_active = is_active;
    org.updated_at = now;
    emit!(OrganizationActiveToggled { org_id: org.org_id, is_active, timestamp: now });
    Ok(())
}

/// Recovery path: replace the authority (and optionally the settlement wallet) of an
/// organization, e.g. when its id was registered first by the wrong wallet or the
/// owner lost their key. The new wallet must be the one bound and proven in Supabase.
pub fn handle_admin_reassign_organization_authority(
    ctx: Context<OrganizationAdminAction>,
    new_authority: Pubkey,
    new_settlement_wallet: Option<Pubkey>,
) -> Result<()> {
    require!(new_authority != Pubkey::default(), TraceAfricaError::InvalidAuthority);
    let settlement = new_settlement_wallet.unwrap_or(new_authority);
    require!(settlement != Pubkey::default(), TraceAfricaError::InvalidAuthority);

    let now = Clock::get()?.unix_timestamp;
    let org = &mut ctx.accounts.organization;
    let old_authority = org.authority;
    org.authority = new_authority;
    org.settlement_wallet = settlement;
    org.updated_at = now;
    emit!(OrganizationAuthorityReassigned {
        org_id: org.org_id,
        old_authority,
        new_authority,
        settlement_wallet: settlement,
        timestamp: now,
    });
    Ok(())
}
