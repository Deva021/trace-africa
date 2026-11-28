use anchor_lang::prelude::*;
use crate::constants::PLATFORM_CONFIG_SEED;
use crate::errors::TraceAfricaError;
use crate::events::PlatformInitialized;
use crate::state::PlatformConfig;

#[derive(Accounts)]
pub struct InitializePlatform<'info> {
    #[account(
        init,
        payer = payer,
        space = PlatformConfig::LEN,
        seeds = [PLATFORM_CONFIG_SEED],
        bump
    )]
    pub platform_config: Account<'info, PlatformConfig>,

    #[account(mut)]
    pub payer: Signer<'info>,

    pub system_program: Program<'info, System>,
}

pub fn handler(ctx: Context<InitializePlatform>, admin: Pubkey, fee_lamports: u64) -> Result<()> {
    require!(admin != Pubkey::default(), TraceAfricaError::InvalidAuthority);

    let config = &mut ctx.accounts.platform_config;
    config.admin = admin;
    config.fee_lamports = fee_lamports;
    config.is_paused = false;
    config.bump = ctx.bumps.platform_config;
    config.created_at = Clock::get()?.unix_timestamp;

    emit!(PlatformInitialized {
        admin,
        fee_lamports,
        timestamp: config.created_at,
    });

    Ok(())
}
