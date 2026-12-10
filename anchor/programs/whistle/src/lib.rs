//! Whistle onchain program.
//!
//! Challenges: the referee agent commits the SHA-256 of the canonical rules JSON before the
//! deadline (`lock_challenge`), the verdict hash after the deadline (`decide`) and the final
//! verdict hash after the dispute window (`finalize`). Rules can't change after lock and a
//! verdict can't be recorded before the deadline or twice.
//!
//! Community contests: an organizer funds a prize vault (SOL on devnet); entries are free.
//! Only the referee authority can finalize after the deadline and pay out, never more than
//! the vault holds and never before the contest is final.

use anchor_lang::prelude::*;
use anchor_lang::system_program;

declare_id!("D6qmdhsTekEzAXVdfaGjd2pKaBbz1NvPKWWN56unamKw");

pub const CHALLENGE_SEED: &[u8] = b"challenge";
pub const CONTEST_SEED: &[u8] = b"contest";
pub const VAULT_SEED: &[u8] = b"vault";

#[program]
pub mod whistle {
    use super::*;

    pub fn lock_challenge(
        ctx: Context<LockChallenge>,
        challenge_id: [u8; 16],
        terms_hash: [u8; 32],
        deadline: i64,
    ) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        require!(deadline > now, WhistleError::DeadlineInPast);
        let c = &mut ctx.accounts.challenge;
        c.authority = ctx.accounts.authority.key();
        c.challenge_id = challenge_id;
        c.terms_hash = terms_hash;
        c.deadline = deadline;
        c.locked_at = now;
        c.status = ChallengeStatus::Locked as u8;
        c.outcome = 0;
        c.verdict_hash = [0; 32];
        c.final_hash = [0; 32];
        c.decided_at = 0;
        c.finalized_at = 0;
        c.bump = ctx.bumps.challenge;
        emit!(ChallengeLocked { challenge_id, terms_hash, deadline });
        Ok(())
    }

    /// outcome: 1 = side A wins, 2 = side B wins, 3 = no contest.
    pub fn decide(ctx: Context<Referee>, verdict_hash: [u8; 32], outcome: u8) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let c = &mut ctx.accounts.challenge;
        require!(c.status == ChallengeStatus::Locked as u8, WhistleError::AlreadyDecided);
        require!(now >= c.deadline, WhistleError::BeforeDeadline);
        require!((1..=3).contains(&outcome), WhistleError::BadOutcome);
        c.verdict_hash = verdict_hash;
        c.outcome = outcome;
        c.decided_at = now;
        c.status = ChallengeStatus::Decided as u8;
        emit!(ChallengeDecided { challenge_id: c.challenge_id, verdict_hash, outcome });
        Ok(())
    }

    /// Final verdict after the dispute window. A dispute can only keep the outcome or turn it into no contest.
    pub fn finalize(ctx: Context<Referee>, final_hash: [u8; 32], outcome: u8) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let c = &mut ctx.accounts.challenge;
        require!(c.status == ChallengeStatus::Decided as u8, WhistleError::NotDecided);
        require!(outcome == c.outcome || outcome == 3, WhistleError::OutcomeFlip);
        c.final_hash = final_hash;
        c.outcome = outcome;
        c.finalized_at = now;
        c.status = ChallengeStatus::Final as u8;
        emit!(ChallengeFinal { challenge_id: c.challenge_id, final_hash, outcome });
        Ok(())
    }

    pub fn create_contest(
        ctx: Context<CreateContest>,
        contest_id: [u8; 16],
        terms_hash: [u8; 32],
        deadline: i64,
        referee: Pubkey,
    ) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        require!(deadline > now, WhistleError::DeadlineInPast);
        let k = &mut ctx.accounts.contest;
        k.organizer = ctx.accounts.organizer.key();
        k.referee = referee;
        k.contest_id = contest_id;
        k.terms_hash = terms_hash;
        k.deadline = deadline;
        k.status = ContestStatus::Open as u8;
        k.funded = 0;
        k.paid = 0;
        k.verdict_hash = [0; 32];
        k.bump = ctx.bumps.contest;
        k.vault_bump = ctx.bumps.vault;
        Ok(())
    }

    /// Organizer adds prize money to the vault. Participants never pay.
    pub fn fund_contest(ctx: Context<FundContest>, amount: u64) -> Result<()> {
        require!(amount > 0, WhistleError::ZeroAmount);
        require!(ctx.accounts.contest.status == ContestStatus::Open as u8, WhistleError::ContestClosed);
        system_program::transfer(
            CpiContext::new(
                system_program::ID,
                system_program::Transfer {
                    from: ctx.accounts.funder.to_account_info(),
                    to: ctx.accounts.vault.to_account_info(),
                },
            ),
            amount,
        )?;
        let k = &mut ctx.accounts.contest;
        k.funded = k.funded.checked_add(amount).ok_or(WhistleError::Overflow)?;
        Ok(())
    }

    pub fn finalize_contest(ctx: Context<ContestReferee>, verdict_hash: [u8; 32]) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let k = &mut ctx.accounts.contest;
        require!(k.status == ContestStatus::Open as u8, WhistleError::ContestClosed);
        require!(now >= k.deadline, WhistleError::BeforeDeadline);
        k.verdict_hash = verdict_hash;
        k.status = ContestStatus::Final as u8;
        Ok(())
    }

    /// Pay a winner (or refund the organizer on no contest) from the vault.
    pub fn pay(ctx: Context<Pay>, amount: u64) -> Result<()> {
        let k = &ctx.accounts.contest;
        require!(k.status == ContestStatus::Final as u8, WhistleError::NotFinal);
        require!(amount > 0, WhistleError::ZeroAmount);
        let available = ctx.accounts.vault.lamports();
        require!(amount <= available, WhistleError::InsufficientVault);
        let contest_key = k.key();
        let seeds: &[&[u8]] = &[VAULT_SEED, contest_key.as_ref(), &[k.vault_bump]];
        system_program::transfer(
            CpiContext::new_with_signer(
                system_program::ID,
                system_program::Transfer {
                    from: ctx.accounts.vault.to_account_info(),
                    to: ctx.accounts.recipient.to_account_info(),
                },
                &[seeds],
            ),
            amount,
        )?;
        let k = &mut ctx.accounts.contest;
        k.paid = k.paid.checked_add(amount).ok_or(WhistleError::Overflow)?;
        emit!(ContestPaid { contest_id: k.contest_id, recipient: ctx.accounts.recipient.key(), amount });
        Ok(())
    }
}

#[repr(u8)]
pub enum ChallengeStatus {
    Locked = 1,
    Decided = 2,
    Final = 3,
}

#[repr(u8)]
pub enum ContestStatus {
    Open = 1,
    Final = 2,
}

#[account]
#[derive(InitSpace)]
pub struct Challenge {
    pub authority: Pubkey,
    pub challenge_id: [u8; 16],
    pub terms_hash: [u8; 32],
    pub verdict_hash: [u8; 32],
    pub final_hash: [u8; 32],
    pub deadline: i64,
    pub locked_at: i64,
    pub decided_at: i64,
    pub finalized_at: i64,
    pub status: u8,
    pub outcome: u8,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct Contest {
    pub organizer: Pubkey,
    pub referee: Pubkey,
    pub contest_id: [u8; 16],
    pub terms_hash: [u8; 32],
    pub verdict_hash: [u8; 32],
    pub deadline: i64,
    pub funded: u64,
    pub paid: u64,
    pub status: u8,
    pub bump: u8,
    pub vault_bump: u8,
}

#[derive(Accounts)]
#[instruction(challenge_id: [u8; 16])]
pub struct LockChallenge<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    #[account(
        init,
        payer = authority,
        space = 8 + Challenge::INIT_SPACE,
        seeds = [CHALLENGE_SEED, challenge_id.as_ref()],
        bump
    )]
    pub challenge: Account<'info, Challenge>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Referee<'info> {
    pub authority: Signer<'info>,
    #[account(mut, has_one = authority @ WhistleError::NotReferee)]
    pub challenge: Account<'info, Challenge>,
}

#[derive(Accounts)]
#[instruction(contest_id: [u8; 16])]
pub struct CreateContest<'info> {
    #[account(mut)]
    pub organizer: Signer<'info>,
    #[account(
        init,
        payer = organizer,
        space = 8 + Contest::INIT_SPACE,
        seeds = [CONTEST_SEED, contest_id.as_ref()],
        bump
    )]
    pub contest: Account<'info, Contest>,
    /// CHECK: lamport-only PDA vault, validated by seeds.
    #[account(seeds = [VAULT_SEED, contest.key().as_ref()], bump)]
    pub vault: UncheckedAccount<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct FundContest<'info> {
    #[account(mut)]
    pub funder: Signer<'info>,
    #[account(mut)]
    pub contest: Account<'info, Contest>,
    /// CHECK: lamport-only PDA vault, validated by seeds.
    #[account(mut, seeds = [VAULT_SEED, contest.key().as_ref()], bump = contest.vault_bump)]
    pub vault: UncheckedAccount<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct ContestReferee<'info> {
    pub referee: Signer<'info>,
    #[account(mut, has_one = referee @ WhistleError::NotReferee)]
    pub contest: Account<'info, Contest>,
}

#[derive(Accounts)]
pub struct Pay<'info> {
    pub referee: Signer<'info>,
    #[account(mut, has_one = referee @ WhistleError::NotReferee)]
    pub contest: Account<'info, Contest>,
    /// CHECK: lamport-only PDA vault, validated by seeds.
    #[account(mut, seeds = [VAULT_SEED, contest.key().as_ref()], bump = contest.vault_bump)]
    pub vault: UncheckedAccount<'info>,
    /// CHECK: any wallet chosen by the referee (winner, or organizer for a refund).
    #[account(mut)]
    pub recipient: UncheckedAccount<'info>,
    pub system_program: Program<'info, System>,
}

#[event]
pub struct ChallengeLocked {
    pub challenge_id: [u8; 16],
    pub terms_hash: [u8; 32],
    pub deadline: i64,
}

#[event]
pub struct ChallengeDecided {
    pub challenge_id: [u8; 16],
    pub verdict_hash: [u8; 32],
    pub outcome: u8,
}

#[event]
pub struct ChallengeFinal {
    pub challenge_id: [u8; 16],
    pub final_hash: [u8; 32],
    pub outcome: u8,
}

#[event]
pub struct ContestPaid {
    pub contest_id: [u8; 16],
    pub recipient: Pubkey,
    pub amount: u64,
}

#[error_code]
pub enum WhistleError {
    #[msg("Deadline must be in the future")]
    DeadlineInPast,
    #[msg("Verdict already recorded")]
    AlreadyDecided,
    #[msg("Cannot decide before the deadline")]
    BeforeDeadline,
    #[msg("Outcome must be 1, 2 or 3")]
    BadOutcome,
    #[msg("Challenge has no verdict yet")]
    NotDecided,
    #[msg("A dispute can only keep the outcome or make it no contest")]
    OutcomeFlip,
    #[msg("Only the referee can do this")]
    NotReferee,
    #[msg("Contest is not open")]
    ContestClosed,
    #[msg("Contest is not final")]
    NotFinal,
    #[msg("Amount exceeds the vault balance")]
    InsufficientVault,
    #[msg("Amount must be greater than zero")]
    ZeroAmount,
    #[msg("Arithmetic overflow")]
    Overflow,
}
