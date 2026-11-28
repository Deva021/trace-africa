use anchor_lang::prelude::*;

use crate::constants::{ORGANIZATION_SEED, PLATFORM_CONFIG_SEED};
use crate::errors::TraceAfricaError;
use crate::events::OrganizationRegistered;
use crate::state::{OrganizationAccount, PlatformConfig, VerificationStatus};

/// The organization's designated wallet registers itself. It must sign (and pay), so a
/// wallet can never be registered as an authority without its owner's approval. The
/// platform admin checks the registered authority against the wallet bound in
/// Supabase before verifying, and can reassign it if someone registered the id first.
#[derive(Accounts)]
#[instruction(org_id: [u8; 16])]
pub struct RegisterOrganization<'info> {
    #[account(
        seeds = [PLATFORM_CONFIG_SEED],
        bump = platform_config.bump,
        constraint = !platform_config.is_paused @ TraceAfricaError::PlatformPaused
    )]
    pub platform_config: Account<'info, PlatformConfig>,

    #[account(
        init,
        payer = authority,
        space = 8 + OrganizationAccount::INIT_SPACE,
        seeds = [ORGANIZATION_SEED, org_id.as_ref()],
        bump
    )]
    pub organization: Account<'info, OrganizationAccount>,

    #[account(mut)]
    pub authority: Signer<'info>,

    pub system_program: Program<'info, System>,
}

pub fn handle_register_organization(
    ctx: Context<RegisterOrganization>,
    org_id: [u8; 16],
    settlement_wallet: Option<Pubkey>,
) -> Result<()> {
    require!(org_id != [0u8; 16], TraceAfricaError::InvalidOrganizationId);
    let authority = ctx.accounts.authority.key();
    let settlement = settlement_wallet.unwrap_or(authority);
    require!(settlement != Pubkey::default(), TraceAfricaError::InvalidAuthority);

    let now = Clock::get()?.unix_timestamp;
    let org = &mut ctx.accounts.organization;
    org.org_id = org_id;
    org.authority = authority;
    org.settlement_wallet = settlement;
    org.verification_status = VerificationStatus::SelfRegistered;
    org.is_active = true;
    org.registered_at = now;
    org.updated_at = now;
    org.bump = ctx.bumps.organization;
    org.reserved = [0u8; 32];

    emit!(OrganizationRegistered { org_id, authority, settlement_wallet: settlement, timestamp: now });
    Ok(())
}
