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
}
