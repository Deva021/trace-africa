//! Executes the compiled program (target/deploy/traceafrica.so) in LiteSVM.
//! Run with `anchor build && cargo test -p traceafrica` (or `npm run chain:test`).

use {
    anchor_lang::{
        prelude::Pubkey,
        solana_program::{
            bpf_loader_upgradeable::{self, UpgradeableLoaderState},
            instruction::Instruction,
            system_program,
        },
        AccountDeserialize, InstructionData, ToAccountMetas,
    },
    litesvm::LiteSVM,
    solana_keypair::Keypair,
    solana_message::{Message, VersionedMessage},
    solana_signer::Signer,
    solana_transaction::versioned::VersionedTransaction,
    traceafrica::{
        constants::{BATCH_SEED, ORGANIZATION_SEED, PLATFORM_CONFIG_SEED},
        state::{BatchAccount, BatchLifecycleStatus, OrganizationAccount, PlatformConfig, VerificationStatus},
    },
};

// Anchor error codes: custom errors start at 6000 in declaration order.
const UNAUTHORIZED: u32 = 6000;
const PLATFORM_PAUSED: u32 = 6001;
const INVALID_ORGANIZATION_ID: u32 = 6002;
const NOT_UPGRADE_AUTHORITY: u32 = 6004;
const NO_PENDING_ADMIN: u32 = 6005;
const ORGANIZATION_INACTIVE: u32 = 6006;
const INVALID_BATCH_ID: u32 = 6007;
const INVALID_QUANTITY: u32 = 6008;
const INVALID_UNIT: u32 = 6009;
const INVALID_RECORD_HASH: u32 = 6010;
const ACCOUNT_NOT_SIGNER: u32 = 3010;

struct Env {
    svm: LiteSVM,
    deployer: Keypair,
    admin: Keypair,
}

fn platform_config() -> Pubkey {
    Pubkey::find_program_address(&[PLATFORM_CONFIG_SEED], &traceafrica::ID).0
}

fn organization(org_id: &[u8; 16]) -> Pubkey {
    Pubkey::find_program_address(&[ORGANIZATION_SEED, org_id], &traceafrica::ID).0
}

fn program_data() -> Pubkey {
    Pubkey::find_program_address(&[traceafrica::ID.as_ref()], &bpf_loader_upgradeable::ID).0
}

fn funded(svm: &mut LiteSVM) -> Keypair {
    let keypair = Keypair::new();
    svm.airdrop(&keypair.pubkey(), 10_000_000_000).unwrap();
    keypair
}

/// Loads the program through the upgradeable loader and sets `deployer` as its
/// upgrade authority, exactly as `solana program deploy` does on devnet.
fn load_program() -> (LiteSVM, Keypair) {
    let mut svm = LiteSVM::new();
    let bytes = include_bytes!(concat!(env!("CARGO_TARGET_TMPDIR"), "/../deploy/traceafrica.so"));
    svm.add_program(traceafrica::ID, bytes).unwrap();
    let deployer = funded(&mut svm);

    let mut account = svm.get_account(&program_data()).expect("program data account");
    let metadata_len = UpgradeableLoaderState::size_of_programdata_metadata();
    let header = bincode::serialize(&UpgradeableLoaderState::ProgramData {
        slot: 0,
        upgrade_authority_address: Some(deployer.pubkey()),
    })
    .unwrap();
    assert_eq!(header.len(), metadata_len);
    account.data[..metadata_len].copy_from_slice(&header);
    svm.set_account(program_data(), account).unwrap();
    (svm, deployer)
}

fn send(svm: &mut LiteSVM, ix: Instruction, payer: &Keypair, signers: &[&Keypair]) -> Result<(), String> {
    svm.expire_blockhash();
    let msg = Message::new_with_blockhash(&[ix], Some(&payer.pubkey()), &svm.latest_blockhash());
    let tx = VersionedTransaction::try_new(VersionedMessage::Legacy(msg), signers).map_err(|e| e.to_string())?;
    svm.send_transaction(tx).map(|_| ()).map_err(|failed| format!("{:?}", failed.err))
}

fn assert_custom_error(result: Result<(), String>, code: u32) {
    let error = result.expect_err("transaction should have failed");
    assert!(error.contains(&format!("Custom({code})")), "expected custom error {code}, got {error}");
}

fn initialize_ix(payer: &Pubkey, admin: Pubkey) -> Instruction {
    Instruction::new_with_bytes(
        traceafrica::ID,
        &traceafrica::instruction::InitializePlatform { admin, fee_lamports: 5_000 }.data(),
        traceafrica::accounts::InitializePlatform {
            platform_config: platform_config(),
            payer: *payer,
            program_data: program_data(),
            system_program: system_program::ID,
        }
        .to_account_metas(None),
    )
}

fn register_ix(authority: &Pubkey, org_id: [u8; 16]) -> Instruction {
    Instruction::new_with_bytes(
        traceafrica::ID,
        &traceafrica::instruction::RegisterOrganization { org_id, settlement_wallet: None }.data(),
        traceafrica::accounts::RegisterOrganization {
            platform_config: platform_config(),
            organization: organization(&org_id),
            authority: *authority,
            system_program: system_program::ID,
        }
        .to_account_metas(None),
    )
}

fn org_admin_accounts(admin: &Pubkey, org_id: &[u8; 16]) -> Vec<anchor_lang::prelude::AccountMeta> {
    traceafrica::accounts::OrganizationAdminAction {
        platform_config: platform_config(),
        organization: organization(org_id),
        admin: *admin,
    }
    .to_account_metas(None)
}

fn set_verification_ix(admin: &Pubkey, org_id: &[u8; 16], new_status: VerificationStatus) -> Instruction {
    Instruction::new_with_bytes(
        traceafrica::ID,
        &traceafrica::instruction::SetOrganizationVerification { new_status }.data(),
        org_admin_accounts(admin, org_id),
    )
}

fn set_active_ix(admin: &Pubkey, org_id: &[u8; 16], is_active: bool) -> Instruction {
    Instruction::new_with_bytes(
        traceafrica::ID,
        &traceafrica::instruction::SetOrganizationActive { is_active }.data(),
        org_admin_accounts(admin, org_id),
    )
}

fn platform_admin_accounts(admin: &Pubkey) -> Vec<anchor_lang::prelude::AccountMeta> {
    traceafrica::accounts::PlatformAdminOnly { platform_config: platform_config(), admin: *admin }.to_account_metas(None)
}

fn read_org(svm: &LiteSVM, org_id: &[u8; 16]) -> OrganizationAccount {
    let account = svm.get_account(&organization(org_id)).expect("organization account");
    OrganizationAccount::try_deserialize(&mut account.data.as_slice()).unwrap()
}

fn read_config(svm: &LiteSVM) -> PlatformConfig {
    let account = svm.get_account(&platform_config()).expect("platform config");
    PlatformConfig::try_deserialize(&mut account.data.as_slice()).unwrap()
}

/// Program loaded and platform initialized by the deployer, with a separate admin wallet.
fn initialized() -> Env {
    let (mut svm, deployer) = load_program();
    let admin = funded(&mut svm);
    send(&mut svm, initialize_ix(&deployer.pubkey(), admin.pubkey()), &deployer, &[&deployer]).unwrap();
    Env { svm, deployer, admin }
}

const ORG_A: [u8; 16] = [0xA1; 16];

#[test]
fn only_upgrade_authority_can_initialize_platform() {
    let (mut svm, deployer) = load_program();
    let attacker = funded(&mut svm);

    let result = send(&mut svm, initialize_ix(&attacker.pubkey(), attacker.pubkey()), &attacker, &[&attacker]);
    assert_custom_error(result, NOT_UPGRADE_AUTHORITY);
    assert!(svm.get_account(&platform_config()).is_none());

    let admin = Keypair::new();
    send(&mut svm, initialize_ix(&deployer.pubkey(), admin.pubkey()), &deployer, &[&deployer]).unwrap();
    let config = read_config(&svm);
    assert_eq!(config.admin, admin.pubkey());
    assert_eq!(config.pending_admin, None);
    assert!(!config.is_paused);

    // A second initialization is impossible (the PDA already exists).
    assert!(send(&mut svm, initialize_ix(&deployer.pubkey(), deployer.pubkey()), &deployer, &[&deployer]).is_err());
    assert_eq!(read_config(&svm).admin, admin.pubkey());
}

#[test]
fn organization_registers_with_its_own_signing_wallet() {
    let mut env = initialized();
    let owner_wallet = funded(&mut env.svm);

    send(&mut env.svm, register_ix(&owner_wallet.pubkey(), ORG_A), &owner_wallet, &[&owner_wallet]).unwrap();
    let org = read_org(&env.svm, &ORG_A);
    assert_eq!(org.org_id, ORG_A);
    assert_eq!(org.authority, owner_wallet.pubkey());
    assert_eq!(org.settlement_wallet, owner_wallet.pubkey());
    assert_eq!(org.verification_status, VerificationStatus::SelfRegistered);
    assert!(org.is_active);

    // The same organization id cannot be registered twice.
    let other = funded(&mut env.svm);
    assert!(send(&mut env.svm, register_ix(&other.pubkey(), ORG_A), &other, &[&other]).is_err());
    assert_eq!(read_org(&env.svm, &ORG_A).authority, owner_wallet.pubkey());
}

#[test]
fn a_wallet_cannot_be_registered_without_its_signature() {
    let mut env = initialized();
    let victim = funded(&mut env.svm);
    let attacker = funded(&mut env.svm);

    // Name the victim as authority but strip its signer flag; the attacker pays and signs.
    let mut ix = register_ix(&victim.pubkey(), ORG_A);
    for meta in ix.accounts.iter_mut().filter(|m| m.pubkey == victim.pubkey()) {
        meta.is_signer = false;
    }
    assert_custom_error(send(&mut env.svm, ix, &attacker, &[&attacker]), ACCOUNT_NOT_SIGNER);
    assert!(env.svm.get_account(&organization(&ORG_A)).is_none());
}

#[test]
fn zero_organization_id_is_rejected() {
    let mut env = initialized();
    let wallet = funded(&mut env.svm);
    assert_custom_error(send(&mut env.svm, register_ix(&wallet.pubkey(), [0u8; 16]), &wallet, &[&wallet]), INVALID_ORGANIZATION_ID);
}

#[test]
fn only_platform_admin_sets_verification() {
    let mut env = initialized();
    let owner_wallet = funded(&mut env.svm);
    send(&mut env.svm, register_ix(&owner_wallet.pubkey(), ORG_A), &owner_wallet, &[&owner_wallet]).unwrap();

    // The organization's own authority cannot verify itself; neither can the deployer.
    for outsider in [&owner_wallet, &env.deployer] {
        let ix = set_verification_ix(&outsider.pubkey(), &ORG_A, VerificationStatus::Verified);
        assert_custom_error(send(&mut env.svm, ix, outsider, &[outsider]), UNAUTHORIZED);
    }
    assert_eq!(read_org(&env.svm, &ORG_A).verification_status, VerificationStatus::SelfRegistered);

    let admin = env.admin.insecure_clone();
    for status in [VerificationStatus::PendingReview, VerificationStatus::Verified, VerificationStatus::Revoked] {
        send(&mut env.svm, set_verification_ix(&admin.pubkey(), &ORG_A, status), &admin, &[&admin]).unwrap();
        assert_eq!(read_org(&env.svm, &ORG_A).verification_status, status);
    }
}

#[test]
fn organization_cannot_lift_its_own_suspension() {
    let mut env = initialized();
    let owner_wallet = funded(&mut env.svm);
    send(&mut env.svm, register_ix(&owner_wallet.pubkey(), ORG_A), &owner_wallet, &[&owner_wallet]).unwrap();
    let admin = env.admin.insecure_clone();

    assert_custom_error(
        send(&mut env.svm, set_active_ix(&owner_wallet.pubkey(), &ORG_A, false), &owner_wallet, &[&owner_wallet]),
        UNAUTHORIZED,
    );
    send(&mut env.svm, set_active_ix(&admin.pubkey(), &ORG_A, false), &admin, &[&admin]).unwrap();
    assert!(!read_org(&env.svm, &ORG_A).is_active);

    assert_custom_error(
        send(&mut env.svm, set_active_ix(&owner_wallet.pubkey(), &ORG_A, true), &owner_wallet, &[&owner_wallet]),
        UNAUTHORIZED,
    );
    assert!(!read_org(&env.svm, &ORG_A).is_active);

    send(&mut env.svm, set_active_ix(&admin.pubkey(), &ORG_A, true), &admin, &[&admin]).unwrap();
    assert!(read_org(&env.svm, &ORG_A).is_active);
}

#[test]
fn pause_blocks_new_registrations_and_is_admin_only() {
    let mut env = initialized();
    let admin = env.admin.insecure_clone();
    let outsider = funded(&mut env.svm);
    let pause = |signer: &Keypair, is_paused: bool| {
        Instruction::new_with_bytes(
            traceafrica::ID,
            &traceafrica::instruction::SetPlatformPaused { is_paused }.data(),
            platform_admin_accounts(&signer.pubkey()),
        )
    };

    assert_custom_error(send(&mut env.svm, pause(&outsider, true), &outsider, &[&outsider]), UNAUTHORIZED);
    send(&mut env.svm, pause(&admin, true), &admin, &[&admin]).unwrap();
    assert!(read_config(&env.svm).is_paused);

    let wallet = funded(&mut env.svm);
    assert_custom_error(send(&mut env.svm, register_ix(&wallet.pubkey(), ORG_A), &wallet, &[&wallet]), PLATFORM_PAUSED);

    send(&mut env.svm, pause(&admin, false), &admin, &[&admin]).unwrap();
    send(&mut env.svm, register_ix(&wallet.pubkey(), ORG_A), &wallet, &[&wallet]).unwrap();
}

#[test]
fn admin_reassigns_a_squatted_organization() {
    let mut env = initialized();
    let squatter = funded(&mut env.svm);
    let rightful_wallet = Keypair::new();
    send(&mut env.svm, register_ix(&squatter.pubkey(), ORG_A), &squatter, &[&squatter]).unwrap();

    let reassign = |signer: &Pubkey| {
        Instruction::new_with_bytes(
            traceafrica::ID,
            &traceafrica::instruction::AdminReassignOrganizationAuthority {
                new_authority: rightful_wallet.pubkey(),
                new_settlement_wallet: None,
            }
            .data(),
            org_admin_accounts(signer, &ORG_A),
        )
    };
    assert_custom_error(send(&mut env.svm, reassign(&squatter.pubkey()), &squatter, &[&squatter]), UNAUTHORIZED);

    let admin = env.admin.insecure_clone();
    send(&mut env.svm, reassign(&admin.pubkey()), &admin, &[&admin]).unwrap();
    let org = read_org(&env.svm, &ORG_A);
    assert_eq!(org.authority, rightful_wallet.pubkey());
    assert_eq!(org.settlement_wallet, rightful_wallet.pubkey());
}

#[test]
fn platform_admin_handover_requires_acceptance_by_new_wallet() {
    let mut env = initialized();
    let admin = env.admin.insecure_clone();
    let successor = funded(&mut env.svm);
    let outsider = funded(&mut env.svm);
    let propose = |signer: &Pubkey, proposed_admin: Pubkey| {
        Instruction::new_with_bytes(
            traceafrica::ID,
            &traceafrica::instruction::ProposePlatformAdmin { proposed_admin }.data(),
            platform_admin_accounts(signer),
        )
    };
    let accept = |signer: &Pubkey| {
        Instruction::new_with_bytes(
            traceafrica::ID,
            &traceafrica::instruction::AcceptPlatformAdmin {}.data(),
            traceafrica::accounts::AcceptPlatformAdmin { platform_config: platform_config(), new_admin: *signer }
                .to_account_metas(None),
        )
    };

    assert_custom_error(send(&mut env.svm, accept(&successor.pubkey()), &successor, &[&successor]), NO_PENDING_ADMIN);
    assert_custom_error(
        send(&mut env.svm, propose(&outsider.pubkey(), outsider.pubkey()), &outsider, &[&outsider]),
        UNAUTHORIZED,
    );

    send(&mut env.svm, propose(&admin.pubkey(), successor.pubkey()), &admin, &[&admin]).unwrap();
    assert_eq!(read_config(&env.svm).admin, admin.pubkey(), "proposal alone must not change the admin");
    assert_custom_error(send(&mut env.svm, accept(&outsider.pubkey()), &outsider, &[&outsider]), UNAUTHORIZED);

    send(&mut env.svm, accept(&successor.pubkey()), &successor, &[&successor]).unwrap();
    let config = read_config(&env.svm);
    assert_eq!(config.admin, successor.pubkey());
    assert_eq!(config.pending_admin, None);

    // The previous admin has lost its powers.
    let owner_wallet = funded(&mut env.svm);
    send(&mut env.svm, register_ix(&owner_wallet.pubkey(), ORG_A), &owner_wallet, &[&owner_wallet]).unwrap();
    assert_custom_error(
        send(&mut env.svm, set_verification_ix(&admin.pubkey(), &ORG_A, VerificationStatus::Verified), &admin, &[&admin]),
        UNAUTHORIZED,
    );
}

fn batch_pda(batch_id: &[u8; 16]) -> Pubkey {
    Pubkey::find_program_address(&[BATCH_SEED, batch_id], &traceafrica::ID).0
}

fn register_batch_ix(
    authority: &Pubkey,
    org_id: &[u8; 16],
    batch_id: [u8; 16],
    quantity_scaled: u64,
    unit: [u8; 8],
    record_hash: [u8; 32],
) -> Instruction {
    Instruction::new_with_bytes(
        traceafrica::ID,
        &traceafrica::instruction::RegisterBatch {
            batch_id,
            quantity_scaled,
            unit,
            record_hash,
        }
        .data(),
        traceafrica::accounts::RegisterBatch {
            platform_config: platform_config(),
            organization: organization(org_id),
            batch: batch_pda(&batch_id),
            authority: *authority,
            system_program: system_program::ID,
        }
        .to_account_metas(None),
    )
}

fn read_batch(svm: &LiteSVM, batch_id: &[u8; 16]) -> BatchAccount {
    let account = svm.get_account(&batch_pda(batch_id)).expect("batch account");
    BatchAccount::try_deserialize(&mut account.data.as_slice()).unwrap()
}

const BATCH_1: [u8; 16] = [0xB1; 16];
const HASH_1: [u8; 32] = [0x42; 32];
const KG_UNIT: [u8; 8] = [b'k', b'g', 0, 0, 0, 0, 0, 0];

#[test]
fn authorized_organization_registers_batch_on_chain() {
    let mut env = initialized();
    let owner_wallet = funded(&mut env.svm);
    send(&mut env.svm, register_ix(&owner_wallet.pubkey(), ORG_A), &owner_wallet, &[&owner_wallet]).unwrap();

    send(
        &mut env.svm,
        register_batch_ix(&owner_wallet.pubkey(), &ORG_A, BATCH_1, 600_000_000, KG_UNIT, HASH_1),
        &owner_wallet,
        &[&owner_wallet],
    )
    .unwrap();

    let batch = read_batch(&env.svm, &BATCH_1);
    assert_eq!(batch.batch_id, BATCH_1);
    assert_eq!(batch.originating_org, ORG_A);
    assert_eq!(batch.current_custodian_org, ORG_A);
    assert_eq!(batch.current_custodian, owner_wallet.pubkey());
    assert_eq!(batch.quantity_scaled, 600_000_000);
    assert_eq!(batch.unit, KG_UNIT);
    assert_eq!(batch.record_hash, HASH_1);
    assert_eq!(batch.lifecycle_status, BatchLifecycleStatus::Available);
    assert!(!batch.is_locked);

    // Same batch_id cannot be registered twice.
    assert!(
        send(
            &mut env.svm,
            register_batch_ix(&owner_wallet.pubkey(), &ORG_A, BATCH_1, 600_000_000, KG_UNIT, HASH_1),
            &owner_wallet,
            &[&owner_wallet],
        )
        .is_err()
    );
}

#[test]
fn unauthorized_wallet_or_suspended_org_cannot_register_batch() {
    let mut env = initialized();
    let owner_wallet = funded(&mut env.svm);
    let attacker = funded(&mut env.svm);
    send(&mut env.svm, register_ix(&owner_wallet.pubkey(), ORG_A), &owner_wallet, &[&owner_wallet]).unwrap();

    assert_custom_error(
        send(
            &mut env.svm,
            register_batch_ix(&attacker.pubkey(), &ORG_A, BATCH_1, 600_000_000, KG_UNIT, HASH_1),
            &attacker,
            &[&attacker],
        ),
        UNAUTHORIZED,
    );
    assert!(env.svm.get_account(&batch_pda(&BATCH_1)).is_none());

    let admin = env.admin.insecure_clone();
    send(&mut env.svm, set_active_ix(&admin.pubkey(), &ORG_A, false), &admin, &[&admin]).unwrap();
    assert_custom_error(
        send(
            &mut env.svm,
            register_batch_ix(&owner_wallet.pubkey(), &ORG_A, BATCH_1, 600_000_000, KG_UNIT, HASH_1),
            &owner_wallet,
            &[&owner_wallet],
        ),
        ORGANIZATION_INACTIVE,
    );
}

#[test]
fn invalid_batch_inputs_are_rejected_on_chain() {
    let mut env = initialized();
    let owner_wallet = funded(&mut env.svm);
    send(&mut env.svm, register_ix(&owner_wallet.pubkey(), ORG_A), &owner_wallet, &[&owner_wallet]).unwrap();

    assert_custom_error(
        send(
            &mut env.svm,
            register_batch_ix(&owner_wallet.pubkey(), &ORG_A, [0u8; 16], 100, KG_UNIT, HASH_1),
            &owner_wallet,
            &[&owner_wallet],
        ),
        INVALID_BATCH_ID,
    );
    assert_custom_error(
        send(
            &mut env.svm,
            register_batch_ix(&owner_wallet.pubkey(), &ORG_A, BATCH_1, 0, KG_UNIT, HASH_1),
            &owner_wallet,
            &[&owner_wallet],
        ),
        INVALID_QUANTITY,
    );
    assert_custom_error(
        send(
            &mut env.svm,
            register_batch_ix(&owner_wallet.pubkey(), &ORG_A, BATCH_1, 100, [0u8; 8], HASH_1),
            &owner_wallet,
            &[&owner_wallet],
        ),
        INVALID_UNIT,
    );
    assert_custom_error(
        send(
            &mut env.svm,
            register_batch_ix(&owner_wallet.pubkey(), &ORG_A, BATCH_1, 100, KG_UNIT, [0u8; 32]),
            &owner_wallet,
            &[&owner_wallet],
        ),
        INVALID_RECORD_HASH,
    );
}

