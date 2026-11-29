use anchor_lang::prelude::*;

use crate::constants::{BATCH_SEED, ORGANIZATION_SEED, PLATFORM_CONFIG_SEED};
use crate::errors::TraceAfricaError;
use crate::events::BatchTransformed;
use crate::state::{BatchAccount, BatchLifecycleStatus, OrganizationAccount, PlatformConfig};

/// Two registered input batches held by the signing organization become exactly one
/// output batch in a single transaction: both inputs are consumed and the output records
/// both parent ids. Any failed check aborts the whole transaction (Solana atomicity).
#[derive(Accounts)]
#[instruction(output_batch_id: [u8; 16])]
pub struct TransformBatches<'info> {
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

    #[account(mut, seeds = [BATCH_SEED, input_a.batch_id.as_ref()], bump = input_a.bump)]
    pub input_a: Account<'info, BatchAccount>,

    #[account(mut, seeds = [BATCH_SEED, input_b.batch_id.as_ref()], bump = input_b.bump)]
    pub input_b: Account<'info, BatchAccount>,

    #[account(
        init,
        payer = authority,
        space = 8 + BatchAccount::INIT_SPACE,
        seeds = [BATCH_SEED, output_batch_id.as_ref()],
        bump
    )]
    pub output: Account<'info, BatchAccount>,

    #[account(mut)]
    pub authority: Signer<'info>,

    pub system_program: Program<'info, System>,
}

fn check_input(input: &BatchAccount, org_id: &[u8; 16]) -> Result<()> {
    require!(
        input.lifecycle_status == BatchLifecycleStatus::Available && !input.is_locked,
        TraceAfricaError::BatchNotAvailable
    );
    require!(input.current_custodian_org == *org_id, TraceAfricaError::NotCustodian);
    Ok(())
}

pub fn handle_transform_batches(
    ctx: Context<TransformBatches>,
    output_batch_id: [u8; 16],
    quantity_scaled: u64,
    unit: [u8; 8],
    record_hash: [u8; 32],
) -> Result<()> {
    require!(output_batch_id != [0u8; 16], TraceAfricaError::InvalidBatchId);
    require!(quantity_scaled > 0, TraceAfricaError::InvalidQuantity);
    require!(unit != [0u8; 8], TraceAfricaError::InvalidUnit);
    require!(record_hash != [0u8; 32], TraceAfricaError::InvalidRecordHash);
    require!(
        ctx.accounts.input_a.key() != ctx.accounts.input_b.key()
            && ctx.accounts.input_a.batch_id != ctx.accounts.input_b.batch_id,
        TraceAfricaError::DuplicateInput
    );

    let org_id = ctx.accounts.organization.org_id;
    let authority = ctx.accounts.authority.key();
    check_input(&ctx.accounts.input_a, &org_id)?;
    check_input(&ctx.accounts.input_b, &org_id)?;

    let now = Clock::get()?.unix_timestamp;
    let parent_a = ctx.accounts.input_a.batch_id;
    let parent_b = ctx.accounts.input_b.batch_id;

    for input in [&mut ctx.accounts.input_a, &mut ctx.accounts.input_b] {
        input.lifecycle_status = BatchLifecycleStatus::Consumed;
        input.updated_at = now;
    }

    let output = &mut ctx.accounts.output;
    output.batch_id = output_batch_id;
    output.originating_org = org_id;
    output.current_custodian_org = org_id;
    output.current_custodian = authority;
    output.quantity_scaled = quantity_scaled;
    output.unit = unit;
    output.record_hash = record_hash;
    output.lifecycle_status = BatchLifecycleStatus::Available;
    output.is_locked = false;
    output.registered_at = now;
    output.updated_at = now;
    output.bump = ctx.bumps.output;
    output.parent_a = parent_a;
    output.parent_b = parent_b;

    emit!(BatchTransformed {
        output_batch_id,
        parent_a,
        parent_b,
        organization: org_id,
        authority,
        quantity_scaled,
        record_hash,
        timestamp: now,
    });
    Ok(())
}
