use anchor_lang::prelude::*;

#[error_code]
pub enum TraceAfricaError {
    #[msg("Signer is not allowed to perform this action")]
    Unauthorized,
    #[msg("The platform is paused")]
    PlatformPaused,
    #[msg("Organization id must not be all zeros")]
    InvalidOrganizationId,
    #[msg("Wallet must not be the default public key")]
    InvalidAuthority,
    #[msg("Only the program upgrade authority can initialize the platform")]
    NotUpgradeAuthority,
    #[msg("No pending platform admin to accept")]
    NoPendingAdmin,
    #[msg("Organization is suspended on chain")]
    OrganizationInactive,
    #[msg("Batch id must not be all zeros")]
    InvalidBatchId,
    #[msg("Batch quantity must be greater than zero")]
    InvalidQuantity,
    #[msg("Batch unit must not be empty")]
    InvalidUnit,
    #[msg("Batch record hash must not be all zeros")]
    InvalidRecordHash,
    #[msg("Batch is not available (consumed, pending transfer, or reserved)")]
    BatchNotAvailable,
    #[msg("Batch is not held by this organization")]
    NotCustodian,
    #[msg("The two transformation inputs must be different batches")]
    DuplicateInput,
    #[msg("Sender and receiver organizations must differ")]
    SameOrganization,
    #[msg("Transfer does not belong to this batch or organization")]
    TransferMismatch,
    #[msg("Organization must be platform-verified for commercial sales")]
    OrganizationNotVerified,
    #[msg("Sale is not in the required state")]
    InvalidSaleState,
    #[msg("Sale terms do not match")]
    SaleTermsMismatch,
    #[msg("Sale must be paid before custody can complete")]
    SaleNotPaid,
    #[msg("Wrong payment method for this sale")]
    WrongPaymentMethod,
    #[msg("Sale price must be greater than zero")]
    InvalidPrice,
    #[msg("Sale id must not be all zeros")]
    InvalidSaleId,
}
