use anchor_lang::prelude::*;

use crate::constants::{BATCH_SEED, ORGANIZATION_SEED, PLATFORM_CONFIG_SEED};
use crate::errors::TraceAfricaError;
use crate::events::BatchRegistered;
use crate::state::{BatchAccount, BatchLifecycleStatus, OrganizationAccount, PlatformConfig};

/// Registers a finalized source batch on chain. Only the active organization's
/// designated signing authority may sign and pay for this instruction.
#[derive(Accounts)]
#[instruction(batch_id: [u8; 16])]
pub struct RegisterBatch<'info> {
    #[account(
        seeds = [PLATFORM_CONFIG_SEED],
        bump = platform_config.bump,
        constraint = !platform_config.is_paused @ TraceAfricaError::PlatformPaused
    )]
    pub platform_config: Account<'info, PlatformConfig>,

    #[account(
        seeds = [ORGANIZATION_SEED, organization.org_id.as_ref()],
        bump = organization.bump,
        has_one = authority @ TraceAfricaError::Unauthorized,
        constraint = organization.is_active @ TraceAfricaError::OrganizationInactive
    )]
    pub organization: Account<'info, OrganizationAccount>,

    #[account(
        init,
        payer = authority,
        space = 8 + BatchAccount::INIT_SPACE,
        seeds = [BATCH_SEED, batch_id.as_ref()],
        bump
    )]
    pub batch: Account<'info, BatchAccount>,

    #[account(mut)]
    pub authority: Signer<'info>,

    pub system_program: Program<'info, System>,
}

pub fn handle_register_batch(
    ctx: Context<RegisterBatch>,
    batch_id: [u8; 16],
    quantity_scaled: u64,
    unit: [u8; 8],
    record_hash: [u8; 32],
) -> Result<()> {
    require!(batch_id != [0u8; 16], TraceAfricaError::InvalidBatchId);
    require!(quantity_scaled > 0, TraceAfricaError::InvalidQuantity);
    require!(unit != [0u8; 8], TraceAfricaError::InvalidUnit);
    require!(record_hash != [0u8; 32], TraceAfricaError::InvalidRecordHash);

    let now = Clock::get()?.unix_timestamp;
    let org = &ctx.accounts.organization;
    let authority = ctx.accounts.authority.key();

    let batch = &mut ctx.accounts.batch;
    batch.batch_id = batch_id;
    batch.originating_org = org.org_id;
    batch.current_custodian_org = org.org_id;
    batch.current_custodian = authority;
    batch.quantity_scaled = quantity_scaled;
    batch.unit = unit;
    batch.record_hash = record_hash;
    batch.lifecycle_status = BatchLifecycleStatus::Available;
    batch.is_locked = false;
    batch.registered_at = now;
    batch.updated_at = now;
    batch.bump = ctx.bumps.batch;
    batch.parent_a = [0u8; 16];
    batch.parent_b = [0u8; 16];

    emit!(BatchRegistered {
        batch_id,
        originating_org: org.org_id,
        authority,
        quantity_scaled,
        unit,
        record_hash,
        timestamp: now,
    });
    Ok(())
}
