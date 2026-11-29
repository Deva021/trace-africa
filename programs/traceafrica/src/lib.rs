use anchor_lang::prelude::*;

pub mod constants;
pub mod errors;
pub mod events;
pub mod instructions;
pub mod state;

pub use instructions::*;
pub use state::{BatchLifecycleStatus, PaymentMethod, SaleStatus, VerificationStatus};

declare_id!("79DUA4YxWhngxsBRxsohMGELofZsmibEbhYyJAs7Rvg9");

#[program]
pub mod traceafrica {
    use super::*;

    /// Create the platform config. Only the program upgrade authority may call this.
    pub fn initialize_platform(ctx: Context<InitializePlatform>, admin: Pubkey, fee_lamports: u64) -> Result<()> {
        instructions::initialize_platform::handle_initialize_platform(ctx, admin, fee_lamports)
    }

    /// Current admin proposes a new platform admin (two-step handover).
    pub fn propose_platform_admin(ctx: Context<PlatformAdminOnly>, proposed_admin: Pubkey) -> Result<()> {
        instructions::platform_admin::handle_propose_platform_admin(ctx, proposed_admin)
    }

    /// The proposed admin signs to accept the handover.
    pub fn accept_platform_admin(ctx: Context<AcceptPlatformAdmin>) -> Result<()> {
        instructions::platform_admin::handle_accept_platform_admin(ctx)
    }

    /// Admin pauses or unpauses new organization registrations.
    pub fn set_platform_paused(ctx: Context<PlatformAdminOnly>, is_paused: bool) -> Result<()> {
        instructions::platform_admin::handle_set_platform_paused(ctx, is_paused)
    }

    /// The organization's wallet registers itself as the organization authority.
    pub fn register_organization(
        ctx: Context<RegisterOrganization>,
        org_id: [u8; 16],
        settlement_wallet: Option<Pubkey>,
    ) -> Result<()> {
        instructions::register_organization::handle_register_organization(ctx, org_id, settlement_wallet)
    }

    /// An active organization's bound authority wallet commits a finalized batch on chain.
    pub fn register_batch(
        ctx: Context<RegisterBatch>,
        batch_id: [u8; 16],
        quantity_scaled: u64,
        unit: [u8; 8],
        record_hash: [u8; 32],
    ) -> Result<()> {
        instructions::register_batch::handle_register_batch(ctx, batch_id, quantity_scaled, unit, record_hash)
    }

    /// Admin records the platform verification decision on chain.
    pub fn set_organization_verification(
        ctx: Context<OrganizationAdminAction>,
        new_status: VerificationStatus,
    ) -> Result<()> {
        instructions::organization_admin::handle_set_organization_verification(ctx, new_status)
    }

    /// Admin suspends or reactivates an organization.
    pub fn set_organization_active(ctx: Context<OrganizationAdminAction>, is_active: bool) -> Result<()> {
        instructions::organization_admin::handle_set_organization_active(ctx, is_active)
    }

    /// Admin replaces an organization's authority (recovery / squatting resolution).
    pub fn admin_reassign_organization_authority(
        ctx: Context<OrganizationAdminAction>,
        new_authority: Pubkey,
        new_settlement_wallet: Option<Pubkey>,
    ) -> Result<()> {
        instructions::organization_admin::handle_admin_reassign_organization_authority(
            ctx,
            new_authority,
            new_settlement_wallet,
        )
    }

    /// Atomically consumes two available input batches held by the signing organization
    /// and registers one output batch that records both parents.
    pub fn transform_batches(
        ctx: Context<TransformBatches>,
        output_batch_id: [u8; 16],
        quantity_scaled: u64,
        unit: [u8; 8],
        record_hash: [u8; 32],
    ) -> Result<()> {
        instructions::transform::handle_transform_batches(ctx, output_batch_id, quantity_scaled, unit, record_hash)
    }

    /// Custodian proposes a custody transfer; custody changes only on `accept_transfer`.
    pub fn initiate_transfer(ctx: Context<InitiateTransfer>) -> Result<()> {
        instructions::custody::handle_initiate_transfer(ctx)
    }

    /// Receiver's authority accepts custody (sale-linked transfers require a paid sale).
    pub fn accept_transfer(ctx: Context<AcceptTransfer>) -> Result<()> {
        instructions::custody::handle_accept_transfer(ctx)
    }

    /// Sender cancels or receiver rejects a pending transfer.
    pub fn cancel_transfer(ctx: Context<CancelTransfer>) -> Result<()> {
        instructions::custody::handle_cancel_transfer(ctx)
    }

    /// Verified seller proposes fixed sale terms to a verified buyer; reserves the batch.
    pub fn create_sale(
        ctx: Context<CreateSale>,
        sale_id: [u8; 16],
        price_lamports: u64,
        payment_method: PaymentMethod,
        terms_hash: [u8; 32],
    ) -> Result<()> {
        instructions::sales::handle_create_sale(ctx, sale_id, price_lamports, payment_method, terms_hash)
    }

    /// Verified buyer accepts the exact terms.
    pub fn accept_sale(ctx: Context<AcceptSale>, expected_price_lamports: u64, expected_terms_hash: [u8; 32]) -> Result<()> {
        instructions::sales::handle_accept_sale(ctx, expected_price_lamports, expected_terms_hash)
    }

    /// Seller or buyer cancels an unpaid sale.
    pub fn cancel_sale(ctx: Context<CancelSale>) -> Result<()> {
        instructions::sales::handle_cancel_sale(ctx)
    }

    /// Buyer pays the exact agreed lamports to the seller; sale becomes Paid atomically.
    pub fn pay_sale_sol(ctx: Context<PaySaleSol>) -> Result<()> {
        instructions::sales::handle_pay_sale_sol(ctx)
    }

    /// Platform admin attests a reviewed bank payment for one specific sale.
    pub fn attest_bank_payment(
        ctx: Context<AttestBankPayment>,
        expected_terms_hash: [u8; 32],
        payment_reference: [u8; 32],
    ) -> Result<()> {
        instructions::sales::handle_attest_bank_payment(ctx, expected_terms_hash, payment_reference)
    }
}
