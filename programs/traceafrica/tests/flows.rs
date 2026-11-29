//! T2.3 / T2.5 / T2.6 / T3.1 / T3.3 / T3.4 on-chain flows, executed against the compiled
//! program in LiteSVM. Run with `anchor build && cargo test -p traceafrica`.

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
        constants::{BATCH_SEED, ORGANIZATION_SEED, PLATFORM_CONFIG_SEED, SALE_SEED, TRANSFER_SEED},
        state::{BatchAccount, BatchLifecycleStatus, PaymentMethod, SaleAccount, SaleStatus, VerificationStatus},
    },
};

/// Anchor's ConstraintDuplicateMutableAccount: the same batch passed as both inputs.
const DUPLICATE_MUTABLE_ACCOUNT: u32 = 2040;
const UNAUTHORIZED: u32 = 6000;
const BATCH_NOT_AVAILABLE: u32 = 6011;
const NOT_CUSTODIAN: u32 = 6012;
const SAME_ORGANIZATION: u32 = 6014;
const ORGANIZATION_NOT_VERIFIED: u32 = 6016;
const INVALID_SALE_STATE: u32 = 6017;
const SALE_TERMS_MISMATCH: u32 = 6018;
const SALE_NOT_PAID: u32 = 6019;
const WRONG_PAYMENT_METHOD: u32 = 6020;
const INVALID_SALE_ID: u32 = 6022;

const ORG_A: [u8; 16] = [0xA1; 16];
const ORG_B: [u8; 16] = [0xB2; 16];
const KG: [u8; 8] = [b'k', b'g', 0, 0, 0, 0, 0, 0];
const HASH: [u8; 32] = [0x42; 32];
const TERMS: [u8; 32] = [0x7E; 32];
const PRICE: u64 = 250_000_000;

fn pda(seeds: &[&[u8]]) -> Pubkey {
    Pubkey::find_program_address(seeds, &traceafrica::ID).0
}
fn platform_config() -> Pubkey {
    pda(&[PLATFORM_CONFIG_SEED])
}
fn org(id: &[u8; 16]) -> Pubkey {
    pda(&[ORGANIZATION_SEED, id])
}
fn batch(id: &[u8; 16]) -> Pubkey {
    pda(&[BATCH_SEED, id])
}
fn transfer(id: &[u8; 16]) -> Pubkey {
    pda(&[TRANSFER_SEED, id])
}
fn sale(id: &[u8; 16]) -> Pubkey {
    pda(&[SALE_SEED, id])
}
fn program_data() -> Pubkey {
    Pubkey::find_program_address(&[traceafrica::ID.as_ref()], &bpf_loader_upgradeable::ID).0
}

fn funded(svm: &mut LiteSVM) -> Keypair {
    let k = Keypair::new();
    svm.airdrop(&k.pubkey(), 10_000_000_000).unwrap();
    k
}

fn ix<D: InstructionData, A: ToAccountMetas>(data: D, accounts: A) -> Instruction {
    Instruction::new_with_bytes(traceafrica::ID, &data.data(), accounts.to_account_metas(None))
}

fn send(svm: &mut LiteSVM, ix: Instruction, signer: &Keypair) -> Result<(), String> {
    svm.expire_blockhash();
    let msg = Message::new_with_blockhash(&[ix], Some(&signer.pubkey()), &svm.latest_blockhash());
    let tx = VersionedTransaction::try_new(VersionedMessage::Legacy(msg), &[signer]).map_err(|e| e.to_string())?;
    svm.send_transaction(tx).map(|_| ()).map_err(|f| format!("{:?}", f.err))
}

/// Several instructions in ONE transaction: they all succeed or the whole transaction reverts.
fn send_many(svm: &mut LiteSVM, ixs: &[Instruction], signer: &Keypair) -> Result<(), String> {
    svm.expire_blockhash();
    let msg = Message::new_with_blockhash(ixs, Some(&signer.pubkey()), &svm.latest_blockhash());
    let tx = VersionedTransaction::try_new(VersionedMessage::Legacy(msg), &[signer]).map_err(|e| e.to_string())?;
    svm.send_transaction(tx).map(|_| ()).map_err(|f| format!("{:?}", f.err))
}

fn expect_err(result: Result<(), String>, code: u32) {
    let e = result.expect_err("transaction should have failed");
    assert!(e.contains(&format!("Custom({code})")), "expected custom error {code}, got {e}");
}

fn read_batch(svm: &LiteSVM, id: &[u8; 16]) -> BatchAccount {
    BatchAccount::try_deserialize(&mut svm.get_account(&batch(id)).unwrap().data.as_slice()).unwrap()
}
fn read_sale(svm: &LiteSVM, id: &[u8; 16]) -> SaleAccount {
    SaleAccount::try_deserialize(&mut svm.get_account(&sale(id)).unwrap().data.as_slice()).unwrap()
}

struct Env {
    svm: LiteSVM,
    admin: Keypair,
    a: Keypair,
    b: Keypair,
}

/// Platform initialized; ORG_A (wallet `a`) and ORG_B (wallet `b`) registered on chain.
fn setup() -> Env {
    let mut svm = LiteSVM::new();
    let bytes = include_bytes!(concat!(env!("CARGO_TARGET_TMPDIR"), "/../deploy/traceafrica.so"));
    svm.add_program(traceafrica::ID, bytes).unwrap();
    let deployer = funded(&mut svm);
    let mut account = svm.get_account(&program_data()).unwrap();
    let len = UpgradeableLoaderState::size_of_programdata_metadata();
    let header = bincode::serialize(&UpgradeableLoaderState::ProgramData {
        slot: 0,
        upgrade_authority_address: Some(deployer.pubkey()),
    })
    .unwrap();
    account.data[..len].copy_from_slice(&header);
    svm.set_account(program_data(), account).unwrap();

    let admin = funded(&mut svm);
    send(
        &mut svm,
        ix(
            traceafrica::instruction::InitializePlatform { admin: admin.pubkey(), fee_lamports: 5_000 },
            traceafrica::accounts::InitializePlatform {
                platform_config: platform_config(),
                payer: deployer.pubkey(),
                program_data: program_data(),
                system_program: system_program::ID,
            },
        ),
        &deployer,
    )
    .unwrap();

    let a = funded(&mut svm);
    let b = funded(&mut svm);
    for (k, id) in [(&a, ORG_A), (&b, ORG_B)] {
        send(
            &mut svm,
            ix(
                traceafrica::instruction::RegisterOrganization { org_id: id, settlement_wallet: None },
                traceafrica::accounts::RegisterOrganization {
                    platform_config: platform_config(),
                    organization: org(&id),
                    authority: k.pubkey(),
                    system_program: system_program::ID,
                },
            ),
            k,
        )
        .unwrap();
    }
    Env { svm, admin, a, b }
}

fn verify(env: &mut Env, id: [u8; 16]) {
    let admin = env.admin.insecure_clone();
    send(
        &mut env.svm,
        ix(
            traceafrica::instruction::SetOrganizationVerification { new_status: VerificationStatus::Verified },
            traceafrica::accounts::OrganizationAdminAction {
                platform_config: platform_config(),
                organization: org(&id),
                admin: admin.pubkey(),
            },
        ),
        &admin,
    )
    .unwrap();
}

fn register_batch(env: &mut Env, signer: &Keypair, org_id: [u8; 16], batch_id: [u8; 16]) {
    send(
        &mut env.svm,
        ix(
            traceafrica::instruction::RegisterBatch { batch_id, quantity_scaled: 1_000_000, unit: KG, record_hash: HASH },
            traceafrica::accounts::RegisterBatch {
                platform_config: platform_config(),
                organization: org(&org_id),
                batch: batch(&batch_id),
                authority: signer.pubkey(),
                system_program: system_program::ID,
            },
        ),
        signer,
    )
    .unwrap();
}

fn transform_ix(signer: &Pubkey, org_id: [u8; 16], a: [u8; 16], b: [u8; 16], out: [u8; 16]) -> Instruction {
    ix(
        traceafrica::instruction::TransformBatches {
            output_batch_id: out,
            quantity_scaled: 1_500_000,
            unit: KG,
            record_hash: [0x55; 32],
        },
        traceafrica::accounts::TransformBatches {
            platform_config: platform_config(),
            organization: org(&org_id),
            input_a: batch(&a),
            input_b: batch(&b),
            output: batch(&out),
            authority: *signer,
            system_program: system_program::ID,
        },
    )
}

fn initiate_ix(signer: &Pubkey, from: [u8; 16], to: [u8; 16], batch_id: [u8; 16], sale_id: Option<[u8; 16]>) -> Instruction {
    ix(
        traceafrica::instruction::InitiateTransfer {},
        traceafrica::accounts::InitiateTransfer {
            platform_config: platform_config(),
            from_org: org(&from),
            to_org: org(&to),
            batch: batch(&batch_id),
            transfer: transfer(&batch_id),
            sale: sale_id.map(|s| sale(&s)),
            authority: *signer,
            system_program: system_program::ID,
        },
    )
}

fn accept_ix(signer: &Pubkey, to: [u8; 16], batch_id: [u8; 16], from_authority: Pubkey, sale_id: Option<[u8; 16]>) -> Instruction {
    ix(
        traceafrica::instruction::AcceptTransfer {},
        traceafrica::accounts::AcceptTransfer {
            to_org: org(&to),
            batch: batch(&batch_id),
            transfer: transfer(&batch_id),
            from_authority,
            sale: sale_id.map(|s| sale(&s)),
            authority: *signer,
        },
    )
}

fn cancel_transfer_ix(signer: &Pubkey, party: [u8; 16], batch_id: [u8; 16], from_authority: Pubkey) -> Instruction {
    ix(
        traceafrica::instruction::CancelTransfer {},
        traceafrica::accounts::CancelTransfer {
            party_org: org(&party),
            batch: batch(&batch_id),
            transfer: transfer(&batch_id),
            from_authority,
            authority: *signer,
        },
    )
}

fn create_sale_ix(signer: &Pubkey, seller: [u8; 16], buyer: [u8; 16], batch_id: [u8; 16], sale_id: [u8; 16], method: PaymentMethod) -> Instruction {
    ix(
        traceafrica::instruction::CreateSale { sale_id, price_lamports: PRICE, payment_method: method, terms_hash: TERMS },
        traceafrica::accounts::CreateSale {
            platform_config: platform_config(),
            seller_org: org(&seller),
            buyer_org: org(&buyer),
            batch: batch(&batch_id),
            sale: sale(&sale_id),
            authority: *signer,
            system_program: system_program::ID,
        },
    )
}

fn accept_sale_ix(signer: &Pubkey, buyer: [u8; 16], sale_id: [u8; 16], price: u64, terms: [u8; 32]) -> Instruction {
    ix(
        traceafrica::instruction::AcceptSale { expected_price_lamports: price, expected_terms_hash: terms },
        traceafrica::accounts::AcceptSale { buyer_org: org(&buyer), sale: sale(&sale_id), authority: *signer },
    )
}

fn pay_ix(signer: &Pubkey, buyer: [u8; 16], sale_id: [u8; 16], recipient: Pubkey) -> Instruction {
    ix(
        traceafrica::instruction::PaySaleSol {},
        traceafrica::accounts::PaySaleSol {
            buyer_org: org(&buyer),
            sale: sale(&sale_id),
            seller_settlement: recipient,
            authority: *signer,
            system_program: system_program::ID,
        },
    )
}

fn attest_ix(signer: &Pubkey, sale_id: [u8; 16], terms: [u8; 32]) -> Instruction {
    ix(
        traceafrica::instruction::AttestBankPayment { expected_terms_hash: terms, payment_reference: [0x99; 32] },
        traceafrica::accounts::AttestBankPayment {
            platform_config: platform_config(),
            sale: sale(&sale_id),
            admin: *signer,
        },
    )
}

const IN_1: [u8; 16] = [0x11; 16];
const IN_2: [u8; 16] = [0x12; 16];
const OUT: [u8; 16] = [0x13; 16];
const SALE_1: [u8; 16] = [0x51; 16];

#[test]
fn two_inputs_transform_atomically_into_one_linked_output() {
    let mut env = setup();
    let (a, b) = (env.a.insecure_clone(), env.b.insecure_clone());
    register_batch(&mut env, &a, ORG_A, IN_1);
    register_batch(&mut env, &a, ORG_A, IN_2);
    register_batch(&mut env, &b, ORG_B, [0x21; 16]);

    // Duplicate input, another org's wallet, and another org's batch are rejected.
    expect_err(send(&mut env.svm, transform_ix(&a.pubkey(), ORG_A, IN_1, IN_1, OUT), &a), DUPLICATE_MUTABLE_ACCOUNT);
    expect_err(send(&mut env.svm, transform_ix(&b.pubkey(), ORG_A, IN_1, IN_2, OUT), &b), UNAUTHORIZED);
    expect_err(send(&mut env.svm, transform_ix(&a.pubkey(), ORG_A, IN_1, [0x21; 16], OUT), &a), NOT_CUSTODIAN);
    assert!(env.svm.get_account(&batch(&OUT)).is_none());
    assert_eq!(read_batch(&env.svm, &IN_1).lifecycle_status, BatchLifecycleStatus::Available);

    send(&mut env.svm, transform_ix(&a.pubkey(), ORG_A, IN_1, IN_2, OUT), &a).unwrap();
    assert_eq!(read_batch(&env.svm, &IN_1).lifecycle_status, BatchLifecycleStatus::Consumed);
    assert_eq!(read_batch(&env.svm, &IN_2).lifecycle_status, BatchLifecycleStatus::Consumed);
    let out = read_batch(&env.svm, &OUT);
    assert_eq!((out.parent_a, out.parent_b), (IN_1, IN_2));
    assert_eq!(out.lifecycle_status, BatchLifecycleStatus::Available);
    assert_eq!(out.current_custodian_org, ORG_A);

    // Consumed inputs cannot be reused.
    expect_err(send(&mut env.svm, transform_ix(&a.pubkey(), ORG_A, IN_1, IN_2, [0x14; 16]), &a), BATCH_NOT_AVAILABLE);
    // Source lots have no parents.
    assert_eq!(read_batch(&env.svm, &[0x21; 16]).parent_a, [0u8; 16]);
}

#[test]
fn custody_changes_only_when_receiver_signs() {
    let mut env = setup();
    let (a, b) = (env.a.insecure_clone(), env.b.insecure_clone());
    let attacker = funded(&mut env.svm);
    register_batch(&mut env, &a, ORG_A, IN_1);

    expect_err(send(&mut env.svm, initiate_ix(&a.pubkey(), ORG_A, ORG_A, IN_1, None), &a), SAME_ORGANIZATION);
    expect_err(send(&mut env.svm, initiate_ix(&b.pubkey(), ORG_A, ORG_B, IN_1, None), &b), UNAUTHORIZED);

    send(&mut env.svm, initiate_ix(&a.pubkey(), ORG_A, ORG_B, IN_1, None), &a).unwrap();
    let pending = read_batch(&env.svm, &IN_1);
    assert_eq!(pending.current_custodian_org, ORG_A, "custody must not move before acceptance");
    assert_eq!(pending.lifecycle_status, BatchLifecycleStatus::TransferPending);
    // A second concurrent transfer is impossible.
    assert!(send(&mut env.svm, initiate_ix(&a.pubkey(), ORG_A, ORG_B, IN_1, None), &a).is_err());
    // A pending batch cannot be transformed.
    register_batch(&mut env, &a, ORG_A, IN_2);
    expect_err(send(&mut env.svm, transform_ix(&a.pubkey(), ORG_A, IN_1, IN_2, OUT), &a), BATCH_NOT_AVAILABLE);

    // Wrong wallets cannot accept.
    expect_err(send(&mut env.svm, accept_ix(&attacker.pubkey(), ORG_B, IN_1, a.pubkey(), None), &attacker), UNAUTHORIZED);
    expect_err(send(&mut env.svm, accept_ix(&a.pubkey(), ORG_B, IN_1, a.pubkey(), None), &a), UNAUTHORIZED);

    send(&mut env.svm, accept_ix(&b.pubkey(), ORG_B, IN_1, a.pubkey(), None), &b).unwrap();
    let moved = read_batch(&env.svm, &IN_1);
    assert_eq!(moved.current_custodian_org, ORG_B);
    assert_eq!(moved.current_custodian, b.pubkey());
    assert_eq!(moved.lifecycle_status, BatchLifecycleStatus::Available);
    assert!(env.svm.get_account(&transfer(&IN_1)).is_none(), "transfer account closed");
    // Replay of the acceptance fails; former custodian can no longer move it.
    assert!(send(&mut env.svm, accept_ix(&b.pubkey(), ORG_B, IN_1, a.pubkey(), None), &b).is_err());
    expect_err(send(&mut env.svm, initiate_ix(&a.pubkey(), ORG_A, ORG_B, IN_1, None), &a), NOT_CUSTODIAN);
}

#[test]
fn receiver_rejection_and_sender_cancellation_restore_the_batch() {
    let mut env = setup();
    let (a, b) = (env.a.insecure_clone(), env.b.insecure_clone());
    let attacker = funded(&mut env.svm);
    register_batch(&mut env, &a, ORG_A, IN_1);

    send(&mut env.svm, initiate_ix(&a.pubkey(), ORG_A, ORG_B, IN_1, None), &a).unwrap();
    expect_err(send(&mut env.svm, cancel_transfer_ix(&attacker.pubkey(), ORG_B, IN_1, a.pubkey()), &attacker), UNAUTHORIZED);
    send(&mut env.svm, cancel_transfer_ix(&b.pubkey(), ORG_B, IN_1, a.pubkey()), &b).unwrap();
    let batch = read_batch(&env.svm, &IN_1);
    assert_eq!((batch.lifecycle_status, batch.is_locked, batch.current_custodian_org), (BatchLifecycleStatus::Available, false, ORG_A));

    send(&mut env.svm, initiate_ix(&a.pubkey(), ORG_A, ORG_B, IN_1, None), &a).unwrap();
    send(&mut env.svm, cancel_transfer_ix(&a.pubkey(), ORG_A, IN_1, a.pubkey()), &a).unwrap();
    assert_eq!(read_batch(&env.svm, &IN_1).current_custodian_org, ORG_A);
}

#[test]
fn sol_sale_requires_verification_payment_and_receiver_acceptance() {
    let mut env = setup();
    let (a, b) = (env.a.insecure_clone(), env.b.insecure_clone());
    register_batch(&mut env, &a, ORG_A, IN_1);

    // Unverified organizations cannot trade.
    expect_err(send(&mut env.svm, create_sale_ix(&a.pubkey(), ORG_A, ORG_B, IN_1, SALE_1, PaymentMethod::Sol), &a), ORGANIZATION_NOT_VERIFIED);
    verify(&mut env, ORG_A);
    expect_err(send(&mut env.svm, create_sale_ix(&a.pubkey(), ORG_A, ORG_B, IN_1, SALE_1, PaymentMethod::Sol), &a), ORGANIZATION_NOT_VERIFIED);
    verify(&mut env, ORG_B);

    // Zero sale_id raises InvalidSaleId (6022).
    expect_err(send(&mut env.svm, create_sale_ix(&a.pubkey(), ORG_A, ORG_B, IN_1, [0u8; 16], PaymentMethod::Sol), &a), INVALID_SALE_ID);

    send(&mut env.svm, create_sale_ix(&a.pubkey(), ORG_A, ORG_B, IN_1, SALE_1, PaymentMethod::Sol), &a).unwrap();
    assert!(read_batch(&env.svm, &IN_1).is_locked, "batch reserved by the sale");
    // Reserved batch cannot leave through a non-sale transfer.
    expect_err(send(&mut env.svm, initiate_ix(&a.pubkey(), ORG_A, ORG_B, IN_1, None), &a), BATCH_NOT_AVAILABLE);
    // Paying before acceptance fails.
    expect_err(send(&mut env.svm, pay_ix(&b.pubkey(), ORG_B, SALE_1, a.pubkey()), &b), INVALID_SALE_STATE);
    // Buyer must sign the exact terms.
    expect_err(send(&mut env.svm, accept_sale_ix(&b.pubkey(), ORG_B, SALE_1, PRICE - 1, TERMS), &b), SALE_TERMS_MISMATCH);
    expect_err(send(&mut env.svm, accept_sale_ix(&a.pubkey(), ORG_B, SALE_1, PRICE, TERMS), &a), UNAUTHORIZED);
    send(&mut env.svm, accept_sale_ix(&b.pubkey(), ORG_B, SALE_1, PRICE, TERMS), &b).unwrap();

    // Sale-linked transfer, but unpaid custody completion is rejected on chain.
    send(&mut env.svm, initiate_ix(&a.pubkey(), ORG_A, ORG_B, IN_1, Some(SALE_1)), &a).unwrap();
    expect_err(send(&mut env.svm, accept_ix(&b.pubkey(), ORG_B, IN_1, a.pubkey(), Some(SALE_1)), &b), SALE_NOT_PAID);
    expect_err(send(&mut env.svm, accept_ix(&b.pubkey(), ORG_B, IN_1, a.pubkey(), None), &b), SALE_NOT_PAID);
    assert_eq!(read_batch(&env.svm, &IN_1).current_custodian_org, ORG_A);

    // Wrong recipient fails; exact payment succeeds atomically; second payment fails.
    let wrong = Keypair::new();
    expect_err(send(&mut env.svm, pay_ix(&b.pubkey(), ORG_B, SALE_1, wrong.pubkey()), &b), SALE_TERMS_MISMATCH);
    let seller_before = env.svm.get_balance(&a.pubkey()).unwrap();
    send(&mut env.svm, pay_ix(&b.pubkey(), ORG_B, SALE_1, a.pubkey()), &b).unwrap();
    assert_eq!(env.svm.get_balance(&a.pubkey()).unwrap(), seller_before + PRICE);
    let paid = read_sale(&env.svm, &SALE_1);
    assert_eq!((paid.status, paid.paid_by), (SaleStatus::Paid, b.pubkey()));
    expect_err(send(&mut env.svm, pay_ix(&b.pubkey(), ORG_B, SALE_1, a.pubkey()), &b), INVALID_SALE_STATE);
    assert_eq!(env.svm.get_balance(&a.pubkey()).unwrap(), seller_before + PRICE, "no double payment");

    // Paid: receiver acceptance completes custody and the sale.
    send(&mut env.svm, accept_ix(&b.pubkey(), ORG_B, IN_1, a.pubkey(), Some(SALE_1)), &b).unwrap();
    let batch = read_batch(&env.svm, &IN_1);
    assert_eq!((batch.current_custodian_org, batch.is_locked), (ORG_B, false));
    assert_eq!(read_sale(&env.svm, &SALE_1).status, SaleStatus::Completed);
}

#[test]
fn bank_sale_is_paid_only_by_platform_attestation_for_matching_terms() {
    let mut env = setup();
    let (a, b) = (env.a.insecure_clone(), env.b.insecure_clone());
    let admin = env.admin.insecure_clone();
    let attacker = funded(&mut env.svm);
    verify(&mut env, ORG_A);
    verify(&mut env, ORG_B);
    register_batch(&mut env, &a, ORG_A, IN_1);
    send(&mut env.svm, create_sale_ix(&a.pubkey(), ORG_A, ORG_B, IN_1, SALE_1, PaymentMethod::Bank), &a).unwrap();

    expect_err(send(&mut env.svm, attest_ix(&admin.pubkey(), SALE_1, TERMS), &admin), INVALID_SALE_STATE);
    send(&mut env.svm, accept_sale_ix(&b.pubkey(), ORG_B, SALE_1, PRICE, TERMS), &b).unwrap();
    expect_err(send(&mut env.svm, pay_ix(&b.pubkey(), ORG_B, SALE_1, a.pubkey()), &b), WRONG_PAYMENT_METHOD);
    expect_err(send(&mut env.svm, attest_ix(&attacker.pubkey(), SALE_1, TERMS), &attacker), UNAUTHORIZED);
    expect_err(send(&mut env.svm, attest_ix(&admin.pubkey(), SALE_1, [0x01; 32]), &admin), SALE_TERMS_MISMATCH);

    send(&mut env.svm, attest_ix(&admin.pubkey(), SALE_1, TERMS), &admin).unwrap();
    let paid = read_sale(&env.svm, &SALE_1);
    assert_eq!((paid.status, paid.paid_by, paid.payment_reference), (SaleStatus::Paid, admin.pubkey(), [0x99; 32]));
    expect_err(send(&mut env.svm, attest_ix(&admin.pubkey(), SALE_1, TERMS), &admin), INVALID_SALE_STATE);

    send(&mut env.svm, initiate_ix(&a.pubkey(), ORG_A, ORG_B, IN_1, Some(SALE_1)), &a).unwrap();
    send(&mut env.svm, accept_ix(&b.pubkey(), ORG_B, IN_1, a.pubkey(), Some(SALE_1)), &b).unwrap();
    assert_eq!(read_batch(&env.svm, &IN_1).current_custodian_org, ORG_B);
}

#[test]
fn unpaid_sale_can_be_cancelled_and_releases_the_reservation() {
    let mut env = setup();
    let (a, b) = (env.a.insecure_clone(), env.b.insecure_clone());
    verify(&mut env, ORG_A);
    verify(&mut env, ORG_B);
    register_batch(&mut env, &a, ORG_A, IN_1);
    send(&mut env.svm, create_sale_ix(&a.pubkey(), ORG_A, ORG_B, IN_1, SALE_1, PaymentMethod::Sol), &a).unwrap();
    send(
        &mut env.svm,
        ix(
            traceafrica::instruction::CancelSale {},
            traceafrica::accounts::CancelSale { party_org: org(&ORG_A), sale: sale(&SALE_1), batch: batch(&IN_1), authority: a.pubkey() },
        ),
        &a,
    )
    .unwrap();
    assert_eq!(read_sale(&env.svm, &SALE_1).status, SaleStatus::Cancelled);
    assert!(!read_batch(&env.svm, &IN_1).is_locked);
    expect_err(send(&mut env.svm, accept_sale_ix(&b.pubkey(), ORG_B, SALE_1, PRICE, TERMS), &b), INVALID_SALE_STATE);
}

/// The web app's "Pay & receive lot": once the seller has shipped (sale-linked transfer
/// pending), the buyer signs pay_sale_sol + accept_transfer in ONE transaction, so payment
/// and custody change together (delivery versus payment). If the shipment was withdrawn,
/// the whole transaction reverts and no SOL moves.
#[test]
fn buyer_pays_and_receives_in_one_atomic_transaction() {
    let mut env = setup();
    let (a, b) = (env.a.insecure_clone(), env.b.insecure_clone());
    verify(&mut env, ORG_A);
    verify(&mut env, ORG_B);
    register_batch(&mut env, &a, ORG_A, IN_1);
    send(&mut env.svm, create_sale_ix(&a.pubkey(), ORG_A, ORG_B, IN_1, SALE_1, PaymentMethod::Sol), &a).unwrap();
    send(&mut env.svm, accept_sale_ix(&b.pubkey(), ORG_B, SALE_1, PRICE, TERMS), &b).unwrap();
    let pay_and_receive = [
        pay_ix(&b.pubkey(), ORG_B, SALE_1, a.pubkey()),
        accept_ix(&b.pubkey(), ORG_B, IN_1, a.pubkey(), Some(SALE_1)),
    ];

    // Nothing shipped yet: the combined transaction reverts, the buyer keeps the SOL.
    let (seller0, buyer0) = (env.svm.get_balance(&a.pubkey()).unwrap(), env.svm.get_balance(&b.pubkey()).unwrap());
    assert!(send_many(&mut env.svm, &pay_and_receive, &b).is_err());
    assert_eq!(env.svm.get_balance(&a.pubkey()).unwrap(), seller0);
    // A failed transaction still pays the 5,000-lamport network fee, never the price.
    assert_eq!(env.svm.get_balance(&b.pubkey()).unwrap(), buyer0 - 5_000);
    assert_eq!(read_sale(&env.svm, &SALE_1).status, SaleStatus::Accepted);

    // Shipped then withdrawn by the seller: still reverts atomically.
    send(&mut env.svm, initiate_ix(&a.pubkey(), ORG_A, ORG_B, IN_1, Some(SALE_1)), &a).unwrap();
    send(&mut env.svm, cancel_transfer_ix(&a.pubkey(), ORG_A, IN_1, a.pubkey()), &a).unwrap();
    let seller1 = env.svm.get_balance(&a.pubkey()).unwrap();
    assert!(send_many(&mut env.svm, &pay_and_receive, &b).is_err());
    assert_eq!(env.svm.get_balance(&a.pubkey()).unwrap(), seller1);
    assert_eq!(read_sale(&env.svm, &SALE_1).status, SaleStatus::Accepted);

    // Shipped: one buyer signature pays exactly the price and takes custody.
    send(&mut env.svm, initiate_ix(&a.pubkey(), ORG_A, ORG_B, IN_1, Some(SALE_1)), &a).unwrap();
    let seller2 = env.svm.get_balance(&a.pubkey()).unwrap();
    send_many(&mut env.svm, &pay_and_receive, &b).unwrap();
    let batch = read_batch(&env.svm, &IN_1);
    assert_eq!((batch.current_custodian_org, batch.is_locked), (ORG_B, false));
    let done = read_sale(&env.svm, &SALE_1);
    assert_eq!((done.status, done.paid_by), (SaleStatus::Completed, b.pubkey()));
    // Seller gets the price plus the transfer account's rent refund (it initiated the transfer).
    assert!(env.svm.get_balance(&a.pubkey()).unwrap() >= seller2 + PRICE);
}
