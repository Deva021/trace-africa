use anchor_lang::prelude::*;
use crate::constants::{ORGANIZATION_SEED, PLATFORM_CONFIG_SEED};
use crate::errors::TraceAfricaError;
use crate::events::OrganizationActiveToggled;
use crate::state::{OrganizationAccount, PlatformConfig};

#[derive(Accounts)]
pub struct SetOrganizationActive<'info> {
    #[account(
        seeds = [PLATFORM_CONFIG_SEED],
        bump = platform_config.bump
    )]
    pub platform_config: Account<'info, PlatformConfig>,

    #[account(
        mut,
        seeds = [ORGANIZATION_SEED, organization.org_id.as_ref()],
        bump = organization.bump
    )]
    pub organization: Account<'info, OrganizationAccount>,

    pub signer: Signer<'info>,
}

pub fn handler(ctx: Context<SetOrganizationActive>, is_active: bool) -> Result<()> {
    let config = &ctx.accounts.platform_config;
    let org = &mut ctx.accounts.organization;
    let signer = ctx.accounts.signer.key();

    // Must be either platform admin or the organization's own authority
    require!(
        signer == config.admin || signer == org.authority,
        TraceAfricaError::Unauthorized
    );

    org.is_active = is_active;
    org.updated_at = Clock::get()?.unix_timestamp;

    emit!(OrganizationActiveToggled {
        org_id: org.org_id,
        is_active,
        timestamp: org.updated_at,
    });

    Ok(())
}
