use anchor_lang::prelude::*;
use anchor_lang::solana_program::bpf_loader_upgradeable;

use crate::constants::PLATFORM_CONFIG_SEED;
use crate::errors::TraceAfricaError;
use crate::events::PlatformInitialized;
use crate::state::PlatformConfig;

/// Creates the singleton PlatformConfig. Only the program's upgrade authority (the
/// deployer) may call it, so nobody can front-run initialization and make themselves
/// platform admin. The admin it sets can be a different wallet (e.g. a Phantom wallet).
#[derive(Accounts)]
pub struct InitializePlatform<'info> {
    #[account(
        init,
        payer = payer,
        space = 8 + PlatformConfig::INIT_SPACE,
        seeds = [PLATFORM_CONFIG_SEED],
        bump
    )]
    pub platform_config: Account<'info, PlatformConfig>,

    #[account(mut)]
    pub payer: Signer<'info>,

    /// This program's ProgramData account (address derived from the program id under
    /// the upgradeable loader), whose upgrade authority must be the payer.
    #[account(
        seeds = [crate::ID.as_ref()],
        bump,
        seeds::program = bpf_loader_upgradeable::ID,
        constraint = program_data.upgrade_authority_address == Some(payer.key())
            @ TraceAfricaError::NotUpgradeAuthority
    )]
    pub program_data: Account<'info, ProgramData>,

    pub system_program: Program<'info, System>,
}

pub fn handle_initialize_platform(ctx: Context<InitializePlatform>, admin: Pubkey, fee_lamports: u64) -> Result<()> {
    require!(admin != Pubkey::default(), TraceAfricaError::InvalidAuthority);

    let now = Clock::get()?.unix_timestamp;
    let config = &mut ctx.accounts.platform_config;
    config.admin = admin;
    config.pending_admin = None;
    config.fee_lamports = fee_lamports;
    config.is_paused = false;
    config.created_at = now;
    config.bump = ctx.bumps.platform_config;

    emit!(PlatformInitialized { admin, fee_lamports, timestamp: now });
    Ok(())
}
