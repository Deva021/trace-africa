use anchor_lang::prelude::*;
use crate::constants::PLATFORM_CONFIG_SEED;
use crate::errors::TraceAfricaError;
use crate::events::PlatformPauseToggled;
use crate::state::PlatformConfig;

#[derive(Accounts)]
pub struct SetPlatformPaused<'info> {
    #[account(
        mut,
        seeds = [PLATFORM_CONFIG_SEED],
        bump = platform_config.bump,
        has_one = admin @ TraceAfricaError::Unauthorized
    )]
    pub platform_config: Account<'info, PlatformConfig>,

    pub admin: Signer<'info>,
}

pub fn handler(ctx: Context<SetPlatformPaused>, is_paused: bool) -> Result<()> {
    let config = &mut ctx.accounts.platform_config;
    config.is_paused = is_paused;

    emit!(PlatformPauseToggled {
        is_paused,
        timestamp: Clock::get()?.unix_timestamp,
    });

    Ok(())
}
