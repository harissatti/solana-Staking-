use anchor_lang::prelude::*;
use anchor_spl::token::{self, Token, TokenAccount, Transfer};

// Note: PDA generation is handled directly in the account constraints
// These utility functions are kept for potential future use

pub fn calculate_rewards(
    staked_amount: u64,
    staking_duration_seconds: i64,
    reward_rate_per_second: u64,
) -> Result<u64> {
    // Calculate rewards as: staked_amount * duration * rate
    // This is a simple linear reward calculation
    let duration = staking_duration_seconds as u64;
    
    // Prevent overflow by checking if the calculation would exceed u64::MAX
    let reward = staked_amount
        .checked_mul(duration)
        .and_then(|x| x.checked_mul(reward_rate_per_second))
        .ok_or(ProgramError::InvalidArgument)?;
    
    // Cap rewards at 10% of staked amount per year (31536000 seconds)
    // This prevents excessive reward generation
    let max_reward_per_year = staked_amount / 10; // 10% of staked amount
    let max_reward_for_duration = (max_reward_per_year * duration) / 31536000;
    
    // Ensure we don't return zero for valid calculations
    let capped_reward = if reward > max_reward_for_duration {
        max_reward_for_duration
    } else {
        reward
    };
    
    // Additional safety: ensure minimum reward calculation is reasonable
    if capped_reward == 0 && duration > 0 && staked_amount > 0 {
        // For very short durations, return at least 1 unit if calculation would be positive
        let min_reward = (staked_amount * reward_rate_per_second) / 1000000; // Minimum 1/1000000th
        Ok(min_reward.max(1))
    } else {
        Ok(capped_reward)
    }
}

pub fn get_current_timestamp() -> i64 {
    Clock::get().unwrap().unix_timestamp
}

pub fn transfer_tokens<'info>(
    from: &Account<'info, TokenAccount>,
    to: &Account<'info, TokenAccount>,
    authority: &AccountInfo<'info>,
    amount: u64,
    token_program: &Program<'info, Token>,
) -> Result<()> {
    let cpi_accounts = Transfer {
        from: from.to_account_info(),
        to: to.to_account_info(),
        authority: authority.to_account_info(),
    };
    let cpi_program = token_program.to_account_info();
    let cpi_ctx = CpiContext::new(cpi_program, cpi_accounts);
    
    token::transfer(cpi_ctx, amount)
}

// Note: PDA token transfers are handled directly in the main functions
// This utility function is kept for potential future use
