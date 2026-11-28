use anchor_lang::prelude::*;
use crate::constants::{ORGANIZATION_SEED, PLATFORM_CONFIG_SEED};
use crate::errors::TraceAfricaError;
use crate::events::OrganizationRegistered;
use crate::state::{OrganizationAccount, PlatformConfig};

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
        payer = payer,
        space = OrganizationAccount::LEN,
        seeds = [ORGANIZATION_SEED, org_id.as_ref()],
        bump
    )]
    pub organization: Account<'info, OrganizationAccount>,

    #[account(mut)]
    pub payer: Signer<'info>,

    pub system_program: Program<'info, System>,
}

pub fn handler(
    ctx: Context<RegisterOrganization>,
    org_id: [u8; 16],
    authority: Pubkey,
    settlement_wallet: Option<Pubkey>,
) -> Result<()> {
    require!(org_id != [0u8; 16], TraceAfricaError::InvalidOrganizationId);
    require!(authority != Pubkey::default(), TraceAfricaError::InvalidAuthority);

    let effective_settlement = settlement_wallet.unwrap_or(authority);
    require!(
        effective_settlement != Pubkey::default(),
        TraceAfricaError::InvalidAuthority
    );

    let org = &mut ctx.accounts.organization;
    let clock = Clock::get()?;

    org.org_id = org_id;
    org.authority = authority;
    org.settlement_wallet = effective_settlement;
    org.verification_status = 0; // self_registered
    org.is_active = true;
    org.registered_at = clock.unix_timestamp;
    org.updated_at = clock.unix_timestamp;
    org.bump = ctx.bumps.organization;

    emit!(OrganizationRegistered {
        org_id,
        authority,
        registered_at: org.registered_at,
    });

    Ok(())
}
