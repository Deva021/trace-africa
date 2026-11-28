use anchor_lang::prelude::*;
use crate::constants::PLATFORM_CONFIG_SEED;
use crate::errors::TraceAfricaError;
use crate::events::PlatformAdminUpdated;
use crate::state::PlatformConfig;

#[derive(Accounts)]
pub struct UpdatePlatformAdmin<'info> {
    #[account(
        mut,
        seeds = [PLATFORM_CONFIG_SEED],
        bump = platform_config.bump,
        has_one = admin @ TraceAfricaError::Unauthorized
    )]
    pub platform_config: Account<'info, PlatformConfig>,

    pub admin: Signer<'info>,
}

pub fn handler(ctx: Context<UpdatePlatformAdmin>, new_admin: Pubkey) -> Result<()> {
    require!(new_admin != Pubkey::default(), TraceAfricaError::InvalidAuthority);

    let config = &mut ctx.accounts.platform_config;
    let old_admin = config.admin;
    config.admin = new_admin;

    emit!(PlatformAdminUpdated {
        old_admin,
        new_admin,
        timestamp: Clock::get()?.unix_timestamp,
    });

    Ok(())
}
