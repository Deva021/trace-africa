use anchor_lang::prelude::*;

use crate::constants::PLATFORM_CONFIG_SEED;
use crate::errors::TraceAfricaError;
use crate::events::{PlatformAdminAccepted, PlatformAdminProposed, PlatformPauseToggled};
use crate::state::PlatformConfig;

/// Accounts for actions only the current platform admin may take.
#[derive(Accounts)]
pub struct PlatformAdminOnly<'info> {
    #[account(
        mut,
        seeds = [PLATFORM_CONFIG_SEED],
        bump = platform_config.bump,
        has_one = admin @ TraceAfricaError::Unauthorized
    )]
    pub platform_config: Account<'info, PlatformConfig>,

    pub admin: Signer<'info>,
}

/// Step 1 of an admin handover: the current admin names the new admin.
pub fn handle_propose_platform_admin(ctx: Context<PlatformAdminOnly>, proposed_admin: Pubkey) -> Result<()> {
    require!(proposed_admin != Pubkey::default(), TraceAfricaError::InvalidAuthority);
    let config = &mut ctx.accounts.platform_config;
    config.pending_admin = Some(proposed_admin);
    emit!(PlatformAdminProposed {
        admin: config.admin,
        proposed_admin,
        timestamp: Clock::get()?.unix_timestamp,
    });
    Ok(())
}

/// Emergency pause: blocks new organization registrations.
pub fn handle_set_platform_paused(ctx: Context<PlatformAdminOnly>, is_paused: bool) -> Result<()> {
    ctx.accounts.platform_config.is_paused = is_paused;
    emit!(PlatformPauseToggled { is_paused, timestamp: Clock::get()?.unix_timestamp });
    Ok(())
}

#[derive(Accounts)]
pub struct AcceptPlatformAdmin<'info> {
    #[account(mut, seeds = [PLATFORM_CONFIG_SEED], bump = platform_config.bump)]
    pub platform_config: Account<'info, PlatformConfig>,

    pub new_admin: Signer<'info>,
}

/// Step 2: the proposed wallet signs to accept, proving it controls the key.
pub fn handle_accept_platform_admin(ctx: Context<AcceptPlatformAdmin>) -> Result<()> {
    let config = &mut ctx.accounts.platform_config;
    let pending = config.pending_admin.ok_or(TraceAfricaError::NoPendingAdmin)?;
    require_keys_eq!(pending, ctx.accounts.new_admin.key(), TraceAfricaError::Unauthorized);

    let old_admin = config.admin;
    config.admin = pending;
    config.pending_admin = None;
    emit!(PlatformAdminAccepted {
        old_admin,
        new_admin: pending,
        timestamp: Clock::get()?.unix_timestamp,
    });
    Ok(())
}
