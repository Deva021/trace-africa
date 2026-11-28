use anchor_lang::prelude::*;
use crate::constants::{ORGANIZATION_SEED, PLATFORM_CONFIG_SEED};
use crate::errors::TraceAfricaError;
use crate::events::OrganizationStatusUpdated;
use crate::state::{OrganizationAccount, PlatformConfig};

#[derive(Accounts)]
pub struct SetOrganizationVerification<'info> {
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

pub fn handler(ctx: Context<SetOrganizationVerification>, new_status: u8) -> Result<()> {
    require!(new_status <= 4, TraceAfricaError::InvalidVerificationStatus);

    let org = &mut ctx.accounts.organization;
    org.verification_status = new_status;
    org.updated_at = Clock::get()?.unix_timestamp;

    emit!(OrganizationStatusUpdated {
        org_id: org.org_id,
        new_status,
        timestamp: org.updated_at,
    });

    Ok(())
}
