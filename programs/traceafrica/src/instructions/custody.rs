use anchor_lang::prelude::*;

use crate::constants::{BATCH_SEED, ORGANIZATION_SEED, PLATFORM_CONFIG_SEED, TRANSFER_SEED};
use crate::errors::TraceAfricaError;
use crate::events::{CustodyTransferAccepted, CustodyTransferCancelled, CustodyTransferInitiated};
use crate::state::{
    BatchAccount, BatchLifecycleStatus, CustodyTransfer, OrganizationAccount, PlatformConfig, SaleAccount, SaleStatus,
};

/// The custodian organization's authority proposes moving a batch to another
/// organization. Custody does NOT change here: the batch becomes `TransferPending` and
/// locked until the receiver's authority signs `accept_transfer`.
///
/// Without `sale`: the batch must be free (not reserved). With `sale`: the batch must be
/// reserved by that accepted/paid sale between exactly these two organizations.
#[derive(Accounts)]
pub struct InitiateTransfer<'info> {
    #[account(
        seeds = [PLATFORM_CONFIG_SEED],
        bump = platform_config.bump,
        constraint = !platform_config.is_paused @ TraceAfricaError::PlatformPaused
    )]
    pub platform_config: Account<'info, PlatformConfig>,

    #[account(
        seeds = [ORGANIZATION_SEED, from_org.org_id.as_ref()],
        bump = from_org.bump,
        constraint = from_org.authority == authority.key() @ TraceAfricaError::Unauthorized,
        constraint = from_org.is_active @ TraceAfricaError::OrganizationInactive
    )]
    pub from_org: Account<'info, OrganizationAccount>,

    #[account(
        seeds = [ORGANIZATION_SEED, to_org.org_id.as_ref()],
        bump = to_org.bump,
        constraint = to_org.is_active @ TraceAfricaError::OrganizationInactive,
        constraint = to_org.key() != from_org.key() @ TraceAfricaError::SameOrganization
    )]
    pub to_org: Account<'info, OrganizationAccount>,

    #[account(mut, seeds = [BATCH_SEED, batch.batch_id.as_ref()], bump = batch.bump)]
    pub batch: Account<'info, BatchAccount>,

    #[account(
        init,
        payer = authority,
        space = 8 + CustodyTransfer::INIT_SPACE,
        seeds = [TRANSFER_SEED, batch.batch_id.as_ref()],
        bump
    )]
    pub transfer: Account<'info, CustodyTransfer>,

    pub sale: Option<Account<'info, SaleAccount>>,

    #[account(mut)]
    pub authority: Signer<'info>,

    pub system_program: Program<'info, System>,
}

pub fn handle_initiate_transfer(ctx: Context<InitiateTransfer>) -> Result<()> {
    let from_org_id = ctx.accounts.from_org.org_id;
    let to_org_id = ctx.accounts.to_org.org_id;
    let batch = &mut ctx.accounts.batch;

    require!(batch.lifecycle_status == BatchLifecycleStatus::Available, TraceAfricaError::BatchNotAvailable);
    require!(batch.current_custodian_org == from_org_id, TraceAfricaError::NotCustodian);

    let sale_key = match &ctx.accounts.sale {
        Some(sale) => {
            require!(
                sale.batch_id == batch.batch_id && sale.seller_org == from_org_id && sale.buyer_org == to_org_id,
                TraceAfricaError::SaleTermsMismatch
            );
            require!(
                matches!(sale.status, SaleStatus::Accepted | SaleStatus::Paid),
                TraceAfricaError::InvalidSaleState
            );
            // Reserved by this sale when it was created.
            require!(batch.is_locked, TraceAfricaError::BatchNotAvailable);
            sale.key()
        }
        None => {
            require!(!batch.is_locked, TraceAfricaError::BatchNotAvailable);
            Pubkey::default()
        }
    };

    let now = Clock::get()?.unix_timestamp;
    batch.lifecycle_status = BatchLifecycleStatus::TransferPending;
    batch.is_locked = true;
    batch.updated_at = now;

    let transfer = &mut ctx.accounts.transfer;
    transfer.batch_id = batch.batch_id;
    transfer.from_org = from_org_id;
    transfer.to_org = to_org_id;
    transfer.from_authority = ctx.accounts.authority.key();
    transfer.sale = sale_key;
    transfer.created_at = now;
    transfer.bump = ctx.bumps.transfer;

    emit!(CustodyTransferInitiated {
        batch_id: batch.batch_id,
        from_org: from_org_id,
        to_org: to_org_id,
        sale: sale_key,
        timestamp: now,
    });
    Ok(())
}

/// The receiving organization's authority signs to take custody. For a sale-linked
/// transfer the sale must already be `Paid` (SOL or platform bank attestation).
#[derive(Accounts)]
pub struct AcceptTransfer<'info> {
    #[account(
        seeds = [ORGANIZATION_SEED, to_org.org_id.as_ref()],
        bump = to_org.bump,
        constraint = to_org.authority == authority.key() @ TraceAfricaError::Unauthorized,
        constraint = to_org.is_active @ TraceAfricaError::OrganizationInactive
    )]
    pub to_org: Account<'info, OrganizationAccount>,

    #[account(mut, seeds = [BATCH_SEED, batch.batch_id.as_ref()], bump = batch.bump)]
    pub batch: Account<'info, BatchAccount>,

    #[account(
        mut,
        seeds = [TRANSFER_SEED, batch.batch_id.as_ref()],
        bump = transfer.bump,
        close = from_authority,
        constraint = transfer.to_org == to_org.org_id @ TraceAfricaError::TransferMismatch
    )]
    pub transfer: Account<'info, CustodyTransfer>,

    /// CHECK: rent refund destination; must be the wallet that initiated the transfer.
    #[account(mut, address = transfer.from_authority @ TraceAfricaError::TransferMismatch)]
    pub from_authority: UncheckedAccount<'info>,

    #[account(mut)]
    pub sale: Option<Account<'info, SaleAccount>>,

    pub authority: Signer<'info>,
}

pub fn handle_accept_transfer(ctx: Context<AcceptTransfer>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let transfer_sale = ctx.accounts.transfer.sale;

    if transfer_sale != Pubkey::default() {
        let sale = ctx.accounts.sale.as_mut().ok_or(TraceAfricaError::SaleNotPaid)?;
        require!(sale.key() == transfer_sale, TraceAfricaError::TransferMismatch);
        require!(sale.status == SaleStatus::Paid, TraceAfricaError::SaleNotPaid);
        sale.status = SaleStatus::Completed;
        sale.updated_at = now;
    }

    let new_custodian = ctx.accounts.authority.key();
    let batch = &mut ctx.accounts.batch;
    require!(
        batch.lifecycle_status == BatchLifecycleStatus::TransferPending,
        TraceAfricaError::BatchNotAvailable
    );
    batch.current_custodian_org = ctx.accounts.to_org.org_id;
    batch.current_custodian = new_custodian;
    batch.lifecycle_status = BatchLifecycleStatus::Available;
    batch.is_locked = false;
    batch.updated_at = now;

    emit!(CustodyTransferAccepted {
        batch_id: batch.batch_id,
        from_org: ctx.accounts.transfer.from_org,
        to_org: ctx.accounts.to_org.org_id,
        new_custodian,
        sale: transfer_sale,
        timestamp: now,
    });
    Ok(())
}

/// Sender cancels or receiver rejects a pending transfer. Custody never changed, so the
/// batch simply returns to `Available` (still reserved if it belongs to an open sale).
#[derive(Accounts)]
pub struct CancelTransfer<'info> {
    #[account(
        seeds = [ORGANIZATION_SEED, party_org.org_id.as_ref()],
        bump = party_org.bump,
        constraint = party_org.authority == authority.key() @ TraceAfricaError::Unauthorized,
        constraint = (party_org.org_id == transfer.from_org || party_org.org_id == transfer.to_org) @ TraceAfricaError::Unauthorized
    )]
    pub party_org: Account<'info, OrganizationAccount>,

    #[account(mut, seeds = [BATCH_SEED, batch.batch_id.as_ref()], bump = batch.bump)]
    pub batch: Account<'info, BatchAccount>,

    #[account(
        mut,
        seeds = [TRANSFER_SEED, batch.batch_id.as_ref()],
        bump = transfer.bump,
        close = from_authority
    )]
    pub transfer: Account<'info, CustodyTransfer>,

    /// CHECK: rent refund destination; must be the wallet that initiated the transfer.
    #[account(mut, address = transfer.from_authority @ TraceAfricaError::TransferMismatch)]
    pub from_authority: UncheckedAccount<'info>,

    pub authority: Signer<'info>,
}

pub fn handle_cancel_transfer(ctx: Context<CancelTransfer>) -> Result<()> {
    let party = ctx.accounts.party_org.org_id;
    let transfer = &ctx.accounts.transfer;
    require!(party == transfer.from_org || party == transfer.to_org, TraceAfricaError::Unauthorized);

    let now = Clock::get()?.unix_timestamp;
    let batch = &mut ctx.accounts.batch;
    batch.lifecycle_status = BatchLifecycleStatus::Available;
    batch.is_locked = transfer.sale != Pubkey::default();
    batch.updated_at = now;

    emit!(CustodyTransferCancelled {
        batch_id: batch.batch_id,
        cancelled_by: ctx.accounts.authority.key(),
        rejected_by_receiver: party == transfer.to_org,
        timestamp: now,
    });
    Ok(())
}
