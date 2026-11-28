use anchor_lang::prelude::*;
use crate::constants::{ORGANIZATION_SEED, PLATFORM_CONFIG_SEED};
use crate::errors::TraceAfricaError;
use crate::events::OrganizationAuthorityUpdated;
use crate::state::{OrganizationAccount, PlatformConfig};

#[derive(Accounts)]
pub struct UpdateOrganizationAuthority<'info> {
    #[account(
        seeds = [PLATFORM_CONFIG_SEED],
        bump = platform_config.bump,
        constraint = !platform_config.is_paused @ TraceAfricaError::PlatformPaused
    )]
    pub platform_config: Account<'info, PlatformConfig>,

    #[account(
        mut,
        seeds = [ORGANIZATION_SEED, organization.org_id.as_ref()],
        bump = organization.bump,
        has_one = authority @ TraceAfricaError::Unauthorized
    )]
    pub organization: Account<'info, OrganizationAccount>,

    pub authority: Signer<'info>,
}

pub fn handler(
    ctx: Context<UpdateOrganizationAuthority>,
    new_authority: Pubkey,
) -> Result<()> {
    require!(new_authority != Pubkey::default(), TraceAfricaError::InvalidAuthority);

    let org = &mut ctx.accounts.organization;
    let old_authority = org.authority;
    org.authority = new_authority;
    org.updated_at = Clock::get()?.unix_timestamp;

    emit!(OrganizationAuthorityUpdated {
        org_id: org.org_id,
        old_authority,
        new_authority,
        timestamp: org.updated_at,
    });

    Ok(())
}
