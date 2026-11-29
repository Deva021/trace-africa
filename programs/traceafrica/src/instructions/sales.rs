use anchor_lang::prelude::*;
use anchor_lang::system_program;

use crate::constants::{BATCH_SEED, ORGANIZATION_SEED, PLATFORM_CONFIG_SEED, SALE_SEED};
use crate::errors::TraceAfricaError;
use crate::events::{SaleCreated, SalePaid, SaleStatusChanged};
use crate::state::{
    BatchAccount, BatchLifecycleStatus, OrganizationAccount, PaymentMethod, PlatformConfig, SaleAccount, SaleStatus,
    VerificationStatus,
};

/// A verified seller (current custodian) proposes fixed sale terms to a verified buyer.
/// The batch is reserved (`is_locked`) so it cannot be transformed or transferred
/// elsewhere until the sale completes or is cancelled.
#[derive(Accounts)]
#[instruction(sale_id: [u8; 16])]
pub struct CreateSale<'info> {
    #[account(
        seeds = [PLATFORM_CONFIG_SEED],
        bump = platform_config.bump,
        constraint = !platform_config.is_paused @ TraceAfricaError::PlatformPaused
    )]
    pub platform_config: Account<'info, PlatformConfig>,

    #[account(
        seeds = [ORGANIZATION_SEED, seller_org.org_id.as_ref()],
        bump = seller_org.bump,
        constraint = seller_org.authority == authority.key() @ TraceAfricaError::Unauthorized,
        constraint = seller_org.is_active @ TraceAfricaError::OrganizationInactive,
        constraint = seller_org.verification_status == VerificationStatus::Verified @ TraceAfricaError::OrganizationNotVerified
    )]
    pub seller_org: Account<'info, OrganizationAccount>,

    #[account(
        seeds = [ORGANIZATION_SEED, buyer_org.org_id.as_ref()],
        bump = buyer_org.bump,
        constraint = buyer_org.is_active @ TraceAfricaError::OrganizationInactive,
        constraint = buyer_org.verification_status == VerificationStatus::Verified @ TraceAfricaError::OrganizationNotVerified,
        constraint = buyer_org.key() != seller_org.key() @ TraceAfricaError::SameOrganization
    )]
    pub buyer_org: Account<'info, OrganizationAccount>,

    #[account(mut, seeds = [BATCH_SEED, batch.batch_id.as_ref()], bump = batch.bump)]
    pub batch: Account<'info, BatchAccount>,

    #[account(
        init,
        payer = authority,
        space = 8 + SaleAccount::INIT_SPACE,
        seeds = [SALE_SEED, sale_id.as_ref()],
        bump
    )]
    pub sale: Account<'info, SaleAccount>,

    #[account(mut)]
    pub authority: Signer<'info>,

    pub system_program: Program<'info, System>,
}

pub fn handle_create_sale(
    ctx: Context<CreateSale>,
    sale_id: [u8; 16],
    price_lamports: u64,
    payment_method: PaymentMethod,
    terms_hash: [u8; 32],
) -> Result<()> {
    require!(sale_id != [0u8; 16], TraceAfricaError::InvalidSaleId);
    require!(price_lamports > 0, TraceAfricaError::InvalidPrice);
    require!(terms_hash != [0u8; 32], TraceAfricaError::InvalidRecordHash);

    let seller = &ctx.accounts.seller_org;
    let batch = &mut ctx.accounts.batch;
    require!(
        batch.lifecycle_status == BatchLifecycleStatus::Available && !batch.is_locked,
        TraceAfricaError::BatchNotAvailable
    );
    require!(batch.current_custodian_org == seller.org_id, TraceAfricaError::NotCustodian);

    let now = Clock::get()?.unix_timestamp;
    batch.is_locked = true;
    batch.updated_at = now;

    let sale = &mut ctx.accounts.sale;
    sale.sale_id = sale_id;
    sale.batch_id = batch.batch_id;
    sale.seller_org = seller.org_id;
    sale.buyer_org = ctx.accounts.buyer_org.org_id;
    sale.seller_settlement = seller.settlement_wallet;
    sale.price_lamports = price_lamports;
    sale.payment_method = payment_method;
    sale.terms_hash = terms_hash;
    sale.status = SaleStatus::Proposed;
    sale.payment_reference = [0u8; 32];
    sale.paid_by = Pubkey::default();
    sale.paid_at = 0;
    sale.created_at = now;
    sale.updated_at = now;
    sale.bump = ctx.bumps.sale;

    emit!(SaleCreated {
        sale_id,
        batch_id: batch.batch_id,
        seller_org: seller.org_id,
        buyer_org: sale.buyer_org,
        price_lamports,
        terms_hash,
        timestamp: now,
    });
    Ok(())
}

/// The verified buyer's authority accepts the exact terms it reviewed. Passing the
/// expected price and terms hash binds the signature to those terms.
#[derive(Accounts)]
pub struct AcceptSale<'info> {
    #[account(
        seeds = [ORGANIZATION_SEED, buyer_org.org_id.as_ref()],
        bump = buyer_org.bump,
        constraint = buyer_org.authority == authority.key() @ TraceAfricaError::Unauthorized,
        constraint = buyer_org.is_active @ TraceAfricaError::OrganizationInactive,
        constraint = buyer_org.verification_status == VerificationStatus::Verified @ TraceAfricaError::OrganizationNotVerified
    )]
    pub buyer_org: Account<'info, OrganizationAccount>,

    #[account(
        mut,
        seeds = [SALE_SEED, sale.sale_id.as_ref()],
        bump = sale.bump,
        constraint = sale.buyer_org == buyer_org.org_id @ TraceAfricaError::Unauthorized
    )]
    pub sale: Account<'info, SaleAccount>,

    pub authority: Signer<'info>,
}

pub fn handle_accept_sale(ctx: Context<AcceptSale>, expected_price_lamports: u64, expected_terms_hash: [u8; 32]) -> Result<()> {
    let sale = &mut ctx.accounts.sale;
    require!(sale.status == SaleStatus::Proposed, TraceAfricaError::InvalidSaleState);
    require!(
        sale.price_lamports == expected_price_lamports && sale.terms_hash == expected_terms_hash,
        TraceAfricaError::SaleTermsMismatch
    );
    let now = Clock::get()?.unix_timestamp;
    sale.status = SaleStatus::Accepted;
    sale.updated_at = now;
    emit!(SaleStatusChanged {
        sale_id: sale.sale_id,
        status: SaleStatus::Accepted,
        actor: ctx.accounts.authority.key(),
        timestamp: now,
    });
    Ok(())
}

/// Seller or buyer cancels an unpaid sale; the batch reservation is released.
#[derive(Accounts)]
pub struct CancelSale<'info> {
    #[account(
        seeds = [ORGANIZATION_SEED, party_org.org_id.as_ref()],
        bump = party_org.bump,
        constraint = party_org.authority == authority.key() @ TraceAfricaError::Unauthorized,
        constraint = (party_org.org_id == sale.seller_org || party_org.org_id == sale.buyer_org) @ TraceAfricaError::Unauthorized
    )]
    pub party_org: Account<'info, OrganizationAccount>,

    #[account(mut, seeds = [SALE_SEED, sale.sale_id.as_ref()], bump = sale.bump)]
    pub sale: Account<'info, SaleAccount>,

    #[account(
        mut,
        seeds = [BATCH_SEED, sale.batch_id.as_ref()],
        bump = batch.bump
    )]
    pub batch: Account<'info, BatchAccount>,

    pub authority: Signer<'info>,
}

pub fn handle_cancel_sale(ctx: Context<CancelSale>) -> Result<()> {
    let party = ctx.accounts.party_org.org_id;
    let sale = &mut ctx.accounts.sale;
    require!(party == sale.seller_org || party == sale.buyer_org, TraceAfricaError::Unauthorized);
    require!(
        matches!(sale.status, SaleStatus::Proposed | SaleStatus::Accepted),
        TraceAfricaError::InvalidSaleState
    );
    let batch = &mut ctx.accounts.batch;
    // A pending custody transfer must be cancelled first.
    require!(batch.lifecycle_status == BatchLifecycleStatus::Available, TraceAfricaError::BatchNotAvailable);

    let now = Clock::get()?.unix_timestamp;
    batch.is_locked = false;
    batch.updated_at = now;
    sale.status = SaleStatus::Cancelled;
    sale.updated_at = now;
    emit!(SaleStatusChanged {
        sale_id: sale.sale_id,
        status: SaleStatus::Cancelled,
        actor: ctx.accounts.authority.key(),
        timestamp: now,
    });
    Ok(())
}

/// The buyer's authority pays the exact agreed lamports to the seller's snapshotted
/// settlement wallet and the sale becomes `Paid` in the same instruction.
#[derive(Accounts)]
pub struct PaySaleSol<'info> {
    #[account(
        seeds = [ORGANIZATION_SEED, buyer_org.org_id.as_ref()],
        bump = buyer_org.bump,
        constraint = buyer_org.authority == authority.key() @ TraceAfricaError::Unauthorized,
        constraint = buyer_org.is_active @ TraceAfricaError::OrganizationInactive
    )]
    pub buyer_org: Account<'info, OrganizationAccount>,

    #[account(
        mut,
        seeds = [SALE_SEED, sale.sale_id.as_ref()],
        bump = sale.bump,
        constraint = sale.buyer_org == buyer_org.org_id @ TraceAfricaError::Unauthorized
    )]
    pub sale: Account<'info, SaleAccount>,

    /// CHECK: SOL recipient; must equal the seller settlement wallet stored on the sale.
    #[account(mut, address = sale.seller_settlement @ TraceAfricaError::SaleTermsMismatch)]
    pub seller_settlement: UncheckedAccount<'info>,

    #[account(mut)]
    pub authority: Signer<'info>,

    pub system_program: Program<'info, System>,
}

pub fn handle_pay_sale_sol(ctx: Context<PaySaleSol>) -> Result<()> {
    let sale = &ctx.accounts.sale;
    require!(sale.status == SaleStatus::Accepted, TraceAfricaError::InvalidSaleState);
    require!(sale.payment_method == PaymentMethod::Sol, TraceAfricaError::WrongPaymentMethod);
    let amount = sale.price_lamports;

    system_program::transfer(
        CpiContext::new(
            ctx.accounts.system_program.key(),
            system_program::Transfer {
                from: ctx.accounts.authority.to_account_info(),
                to: ctx.accounts.seller_settlement.to_account_info(),
            },
        ),
        amount,
    )?;

    let now = Clock::get()?.unix_timestamp;
    let payer = ctx.accounts.authority.key();
    let sale = &mut ctx.accounts.sale;
    sale.status = SaleStatus::Paid;
    sale.paid_by = payer;
    sale.paid_at = now;
    sale.updated_at = now;
    emit!(SalePaid {
        sale_id: sale.sale_id,
        price_lamports: amount,
        paid_by: payer,
        recipient: sale.seller_settlement,
        bank_attested: false,
        payment_reference: [0u8; 32],
        timestamp: now,
    });
    Ok(())
}

/// The platform admin attests that the bank payment for this exact sale was reviewed
/// and approved. `payment_reference` is the SHA-256 of the off-chain review decision.
#[derive(Accounts)]
pub struct AttestBankPayment<'info> {
    #[account(
        seeds = [PLATFORM_CONFIG_SEED],
        bump = platform_config.bump,
        has_one = admin @ TraceAfricaError::Unauthorized
    )]
    pub platform_config: Account<'info, PlatformConfig>,

    #[account(mut, seeds = [SALE_SEED, sale.sale_id.as_ref()], bump = sale.bump)]
    pub sale: Account<'info, SaleAccount>,

    pub admin: Signer<'info>,
}

pub fn handle_attest_bank_payment(
    ctx: Context<AttestBankPayment>,
    expected_terms_hash: [u8; 32],
    payment_reference: [u8; 32],
) -> Result<()> {
    require!(payment_reference != [0u8; 32], TraceAfricaError::InvalidRecordHash);
    let sale = &mut ctx.accounts.sale;
    require!(sale.status == SaleStatus::Accepted, TraceAfricaError::InvalidSaleState);
    require!(sale.payment_method == PaymentMethod::Bank, TraceAfricaError::WrongPaymentMethod);
    require!(sale.terms_hash == expected_terms_hash, TraceAfricaError::SaleTermsMismatch);

    let now = Clock::get()?.unix_timestamp;
    let admin = ctx.accounts.admin.key();
    sale.status = SaleStatus::Paid;
    sale.payment_reference = payment_reference;
    sale.paid_by = admin;
    sale.paid_at = now;
    sale.updated_at = now;
    emit!(SalePaid {
        sale_id: sale.sale_id,
        price_lamports: sale.price_lamports,
        paid_by: admin,
        recipient: sale.seller_settlement,
        bank_attested: true,
        payment_reference,
        timestamp: now,
    });
    Ok(())
}
