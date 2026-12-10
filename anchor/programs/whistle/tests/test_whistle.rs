use {
    anchor_lang::{
        prelude::{Clock, Pubkey},
        solana_program::{instruction::Instruction, system_program},
        AccountDeserialize, InstructionData, ToAccountMetas,
    },
    litesvm::LiteSVM,
    solana_keypair::Keypair,
    solana_message::{Message, VersionedMessage},
    solana_signer::Signer,
    solana_transaction::versioned::VersionedTransaction,
    whistle::{Challenge, Contest, CHALLENGE_SEED, CONTEST_SEED, VAULT_SEED},
};

const SOL: u64 = 1_000_000_000;

fn setup() -> (LiteSVM, Keypair) {
    let mut svm = LiteSVM::new();
    let bytes = include_bytes!(concat!(env!("CARGO_TARGET_TMPDIR"), "/../deploy/whistle.so"));
    svm.add_program(whistle::id(), bytes).unwrap();
    let payer = Keypair::new();
    svm.airdrop(&payer.pubkey(), 10 * SOL).unwrap();
    set_time(&mut svm, 1_000_000);
    (svm, payer)
}

fn set_time(svm: &mut LiteSVM, t: i64) {
    let mut clock: Clock = svm.get_sysvar();
    clock.unix_timestamp = t;
    svm.set_sysvar(&clock);
}

fn send(svm: &mut LiteSVM, ix: Instruction, signers: &[&Keypair]) -> Result<(), String> {
    svm.expire_blockhash();
    let bh = svm.latest_blockhash();
    let msg = Message::new_with_blockhash(&[ix], Some(&signers[0].pubkey()), &bh);
    let tx = VersionedTransaction::try_new(VersionedMessage::Legacy(msg), signers).unwrap();
    svm.send_transaction(tx).map(|_| ()).map_err(|e| format!("{:?}", e.err))
}

fn challenge_pda(id: [u8; 16]) -> Pubkey {
    Pubkey::find_program_address(&[CHALLENGE_SEED, &id], &whistle::id()).0
}

fn lock_ix(auth: &Keypair, id: [u8; 16], deadline: i64) -> Instruction {
    Instruction::new_with_bytes(
        whistle::id(),
        &whistle::instruction::LockChallenge { challenge_id: id, terms_hash: [7; 32], deadline }.data(),
        whistle::accounts::LockChallenge { authority: auth.pubkey(), challenge: challenge_pda(id), system_program: system_program::ID }
            .to_account_metas(None),
    )
}

fn decide_ix(auth: &Keypair, id: [u8; 16], outcome: u8) -> Instruction {
    Instruction::new_with_bytes(
        whistle::id(),
        &whistle::instruction::Decide { verdict_hash: [9; 32], outcome }.data(),
        whistle::accounts::Referee { authority: auth.pubkey(), challenge: challenge_pda(id) }.to_account_metas(None),
    )
}

fn finalize_ix(auth: &Keypair, id: [u8; 16], outcome: u8) -> Instruction {
    Instruction::new_with_bytes(
        whistle::id(),
        &whistle::instruction::Finalize { final_hash: [3; 32], outcome }.data(),
        whistle::accounts::Referee { authority: auth.pubkey(), challenge: challenge_pda(id) }.to_account_metas(None),
    )
}

fn read_challenge(svm: &LiteSVM, id: [u8; 16]) -> Challenge {
    let acc = svm.get_account(&challenge_pda(id)).unwrap();
    Challenge::try_deserialize(&mut acc.data.as_slice()).unwrap()
}

#[test]
fn lock_then_decide_then_finalize() {
    let (mut svm, auth) = setup();
    let id = [1u8; 16];
    send(&mut svm, lock_ix(&auth, id, 1_000_600), &[&auth]).unwrap();
    let c = read_challenge(&svm, id);
    assert_eq!(c.terms_hash, [7; 32]);
    assert_eq!(c.status, 1);
    set_time(&mut svm, 1_000_600);
    send(&mut svm, decide_ix(&auth, id, 1), &[&auth]).unwrap();
    assert_eq!(read_challenge(&svm, id).status, 2);
    send(&mut svm, finalize_ix(&auth, id, 1), &[&auth]).unwrap();
    let c = read_challenge(&svm, id);
    assert_eq!(c.status, 3);
    assert_eq!(c.final_hash, [3; 32]);
}

#[test]
fn lock_with_past_deadline_fails() {
    let (mut svm, auth) = setup();
    assert!(send(&mut svm, lock_ix(&auth, [2; 16], 999_999), &[&auth]).is_err());
}

#[test]
fn lock_twice_fails() {
    let (mut svm, auth) = setup();
    send(&mut svm, lock_ix(&auth, [3; 16], 1_000_600), &[&auth]).unwrap();
    assert!(send(&mut svm, lock_ix(&auth, [3; 16], 1_000_900), &[&auth]).is_err());
}

#[test]
fn decide_before_deadline_fails() {
    let (mut svm, auth) = setup();
    let id = [4u8; 16];
    send(&mut svm, lock_ix(&auth, id, 1_000_600), &[&auth]).unwrap();
    set_time(&mut svm, 1_000_599);
    assert!(send(&mut svm, decide_ix(&auth, id, 1), &[&auth]).is_err());
    assert_eq!(read_challenge(&svm, id).status, 1);
}

#[test]
fn decide_twice_fails() {
    let (mut svm, auth) = setup();
    let id = [5u8; 16];
    send(&mut svm, lock_ix(&auth, id, 1_000_600), &[&auth]).unwrap();
    set_time(&mut svm, 1_000_700);
    send(&mut svm, decide_ix(&auth, id, 2), &[&auth]).unwrap();
    assert!(send(&mut svm, decide_ix(&auth, id, 1), &[&auth]).is_err());
    assert_eq!(read_challenge(&svm, id).outcome, 2);
}

#[test]
fn decide_by_stranger_fails() {
    let (mut svm, auth) = setup();
    let id = [6u8; 16];
    send(&mut svm, lock_ix(&auth, id, 1_000_600), &[&auth]).unwrap();
    set_time(&mut svm, 1_000_700);
    let stranger = Keypair::new();
    svm.airdrop(&stranger.pubkey(), SOL).unwrap();
    assert!(send(&mut svm, decide_ix(&stranger, id, 1), &[&stranger]).is_err());
}

#[test]
fn finalize_cannot_flip_a_to_b() {
    let (mut svm, auth) = setup();
    let id = [8u8; 16];
    send(&mut svm, lock_ix(&auth, id, 1_000_600), &[&auth]).unwrap();
    set_time(&mut svm, 1_000_700);
    send(&mut svm, decide_ix(&auth, id, 1), &[&auth]).unwrap();
    assert!(send(&mut svm, finalize_ix(&auth, id, 2), &[&auth]).is_err());
    send(&mut svm, finalize_ix(&auth, id, 3), &[&auth]).unwrap();
    assert_eq!(read_challenge(&svm, id).outcome, 3);
}

#[test]
fn finalize_before_decide_fails() {
    let (mut svm, auth) = setup();
    let id = [9u8; 16];
    send(&mut svm, lock_ix(&auth, id, 1_000_600), &[&auth]).unwrap();
    assert!(send(&mut svm, finalize_ix(&auth, id, 1), &[&auth]).is_err());
}

// ---------- contests ----------

fn contest_pdas(id: [u8; 16]) -> (Pubkey, Pubkey) {
    let contest = Pubkey::find_program_address(&[CONTEST_SEED, &id], &whistle::id()).0;
    let vault = Pubkey::find_program_address(&[VAULT_SEED, contest.as_ref()], &whistle::id()).0;
    (contest, vault)
}

fn create_contest(svm: &mut LiteSVM, organizer: &Keypair, referee: &Pubkey, id: [u8; 16], deadline: i64) -> Result<(), String> {
    let (contest, vault) = contest_pdas(id);
    let ix = Instruction::new_with_bytes(
        whistle::id(),
        &whistle::instruction::CreateContest { contest_id: id, terms_hash: [5; 32], deadline, referee: *referee }.data(),
        whistle::accounts::CreateContest { organizer: organizer.pubkey(), contest, vault, system_program: system_program::ID }
            .to_account_metas(None),
    );
    send(svm, ix, &[organizer])
}

fn fund(svm: &mut LiteSVM, funder: &Keypair, id: [u8; 16], amount: u64) -> Result<(), String> {
    let (contest, vault) = contest_pdas(id);
    let ix = Instruction::new_with_bytes(
        whistle::id(),
        &whistle::instruction::FundContest { amount }.data(),
        whistle::accounts::FundContest { funder: funder.pubkey(), contest, vault, system_program: system_program::ID }
            .to_account_metas(None),
    );
    send(svm, ix, &[funder])
}

fn finalize_contest(svm: &mut LiteSVM, referee: &Keypair, id: [u8; 16]) -> Result<(), String> {
    let (contest, _) = contest_pdas(id);
    let ix = Instruction::new_with_bytes(
        whistle::id(),
        &whistle::instruction::FinalizeContest { verdict_hash: [4; 32] }.data(),
        whistle::accounts::ContestReferee { referee: referee.pubkey(), contest }.to_account_metas(None),
    );
    send(svm, ix, &[referee])
}

fn pay(svm: &mut LiteSVM, referee: &Keypair, id: [u8; 16], recipient: &Pubkey, amount: u64) -> Result<(), String> {
    let (contest, vault) = contest_pdas(id);
    let ix = Instruction::new_with_bytes(
        whistle::id(),
        &whistle::instruction::Pay { amount }.data(),
        whistle::accounts::Pay { referee: referee.pubkey(), contest, vault, recipient: *recipient, system_program: system_program::ID }
            .to_account_metas(None),
    );
    send(svm, ix, &[referee])
}

fn read_contest(svm: &LiteSVM, id: [u8; 16]) -> Contest {
    let acc = svm.get_account(&contest_pdas(id).0).unwrap();
    Contest::try_deserialize(&mut acc.data.as_slice()).unwrap()
}

#[test]
fn contest_full_flow() {
    let (mut svm, referee) = setup();
    let organizer = Keypair::new();
    svm.airdrop(&organizer.pubkey(), 5 * SOL).unwrap();
    let winner = Keypair::new().pubkey();
    let id = [20u8; 16];
    create_contest(&mut svm, &organizer, &referee.pubkey(), id, 1_000_600).unwrap();
    fund(&mut svm, &organizer, id, 2 * SOL).unwrap();
    assert_eq!(read_contest(&svm, id).funded, 2 * SOL);
    set_time(&mut svm, 1_000_600);
    finalize_contest(&mut svm, &referee, id).unwrap();
    pay(&mut svm, &referee, id, &winner, 2 * SOL).unwrap();
    assert_eq!(svm.get_account(&winner).unwrap().lamports, 2 * SOL);
    assert_eq!(read_contest(&svm, id).paid, 2 * SOL);
}

#[test]
fn pay_before_final_fails() {
    let (mut svm, referee) = setup();
    let organizer = Keypair::new();
    svm.airdrop(&organizer.pubkey(), 5 * SOL).unwrap();
    let id = [21u8; 16];
    create_contest(&mut svm, &organizer, &referee.pubkey(), id, 1_000_600).unwrap();
    fund(&mut svm, &organizer, id, SOL).unwrap();
    assert!(pay(&mut svm, &referee, id, &Keypair::new().pubkey(), SOL).is_err());
}

#[test]
fn pay_more_than_vault_fails() {
    let (mut svm, referee) = setup();
    let organizer = Keypair::new();
    svm.airdrop(&organizer.pubkey(), 5 * SOL).unwrap();
    let id = [22u8; 16];
    create_contest(&mut svm, &organizer, &referee.pubkey(), id, 1_000_600).unwrap();
    fund(&mut svm, &organizer, id, SOL).unwrap();
    set_time(&mut svm, 1_000_600);
    finalize_contest(&mut svm, &referee, id).unwrap();
    let err = pay(&mut svm, &referee, id, &Keypair::new().pubkey(), SOL + 1).unwrap_err();
    assert!(err.contains("Custom"), "{err}");
}

#[test]
fn finalize_contest_before_deadline_fails() {
    let (mut svm, referee) = setup();
    let organizer = Keypair::new();
    svm.airdrop(&organizer.pubkey(), 5 * SOL).unwrap();
    let id = [23u8; 16];
    create_contest(&mut svm, &organizer, &referee.pubkey(), id, 1_000_600).unwrap();
    assert!(finalize_contest(&mut svm, &referee, id).is_err());
}

#[test]
fn only_referee_can_pay() {
    let (mut svm, referee) = setup();
    let organizer = Keypair::new();
    svm.airdrop(&organizer.pubkey(), 5 * SOL).unwrap();
    let id = [24u8; 16];
    create_contest(&mut svm, &organizer, &referee.pubkey(), id, 1_000_600).unwrap();
    fund(&mut svm, &organizer, id, SOL).unwrap();
    set_time(&mut svm, 1_000_600);
    finalize_contest(&mut svm, &referee, id).unwrap();
    // organizer is not the referee
    assert!(pay(&mut svm, &organizer, id, &organizer.pubkey(), SOL).is_err());
}
