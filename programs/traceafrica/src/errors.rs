use anchor_lang::prelude::*;

#[error_code]
pub enum TraceAfricaError {
    #[msg("Unauthorized: Signer does not have permission to execute this instruction")]
    Unauthorized,

    #[msg("Platform is currently paused for maintenance")]
    PlatformPaused,

    #[msg("Invalid verification status value")]
    InvalidVerificationStatus,

    #[msg("Organization is suspended or inactive")]
    OrganizationInactive,

    #[msg("Invalid organization ID: Cannot be zeroed")]
    InvalidOrganizationId,

    #[msg("Invalid authority: Cannot be default pubkey or system program")]
    InvalidAuthority,

    #[msg("Numerical overflow")]
    MathOverflow,
}
