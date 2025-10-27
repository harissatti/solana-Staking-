#![allow(unexpected_cfgs)]
#![allow(deprecated)]
use anchor_lang::prelude::*;
use anchor_spl::token::{Mint, Token, TokenAccount, Transfer, self};

// Import our custom modules
mod errors;
mod events;
mod utils;

use errors::*;
use events::*;
use utils::*;

declare_id!("DzpTTWHDcHHC4Wm3ADhmDrvmoPzuc9qLnQFuiFbnFKrm");

// Account structures
#[account]
pub struct StakingVault {
    pub admin: Pubkey,
    pub token_mint: Pubkey,
    pub total_staked: u64,
    pub reward_rate_per_second: u64,
    pub min_stake_amount: u64,
    pub staking_period_seconds: i64,
    pub emergency_penalty_percentage: u64,
    pub is_paused: bool,
    pub bump: u8,
}

#[account]
pub struct Staker {
    pub staker: Pubkey,
    pub staked_amount: u64,
    pub staking_timestamp: i64,
    pub last_claim_timestamp: i64,
    pub lock_end_timestamp: i64,
    pub bump: u8,
}

#[account]
pub struct AdminConfig {
    pub admin: Pubkey,
    pub bump: u8,
}

#[program]
pub mod stakingcontract {
    use super::*;

    pub fn initialize_staking(
        ctx: Context<InitializeStaking>,
        reward_rate_per_second: u64,
        min_stake_amount: u64,
        staking_period_seconds: i64,
        emergency_penalty_percentage: u64,
    ) -> Result<()> {
        // Validate reward rate - should not exceed 10% per year
        // 10% per year = 10/100 = 0.1 = 100000000 (in 9 decimal places)
        // Per second: 100000000 / 31536000 ≈ 3.17
        let max_reward_rate_per_second = 4; // Slightly above 10% to account for rounding
        require!(
            reward_rate_per_second <= max_reward_rate_per_second,
            StakingError::InvalidRewardCalculation
        );
        
        // Validate emergency penalty percentage (0-100%)
        require!(
            emergency_penalty_percentage <= 100,
            StakingError::InvalidRewardCalculation
        );
        
        let staking_vault = &mut ctx.accounts.staking_vault;
        let admin_config = &mut ctx.accounts.admin_config;
        
        staking_vault.admin = ctx.accounts.admin.key();
        staking_vault.token_mint = ctx.accounts.token_mint.key();
        staking_vault.total_staked = 0;
        staking_vault.reward_rate_per_second = reward_rate_per_second;
        staking_vault.min_stake_amount = min_stake_amount;
        staking_vault.staking_period_seconds = staking_period_seconds;
        staking_vault.emergency_penalty_percentage = emergency_penalty_percentage;
        staking_vault.is_paused = false;
        staking_vault.bump = ctx.bumps.staking_vault;
        
        admin_config.admin = ctx.accounts.admin.key();
        admin_config.bump = ctx.bumps.admin_config;
        
        emit!(StakingInitialized {
            admin: ctx.accounts.admin.key(),
            staking_vault: ctx.accounts.staking_vault.key(),
            token_mint: ctx.accounts.token_mint.key(),
            timestamp: get_current_timestamp(),
        });
        
        Ok(())
    }

    pub fn stake(ctx: Context<Stake>, amount: u64) -> Result<()> {
        require!(amount > 0, StakingError::CannotStakeZero);
        
        let staking_vault = &mut ctx.accounts.staking_vault;
        let staker = &mut ctx.accounts.staker;
        
        require!(!staking_vault.is_paused, StakingError::StakingPaused);
        require!(
            amount >= staking_vault.min_stake_amount,
            StakingError::InsufficientStakeAmount
        );
        
        transfer_tokens(
            &ctx.accounts.user_token_account,
            &ctx.accounts.staking_vault_token_account,
            &ctx.accounts.user,
            amount,
            &ctx.accounts.token_program,
        )?;
        
        let current_time = get_current_timestamp();
        
        if staker.staked_amount == 0 {
            staker.staker = ctx.accounts.user.key();
            staker.staking_timestamp = current_time;
            staker.last_claim_timestamp = current_time;
            staker.lock_end_timestamp = current_time + staking_vault.staking_period_seconds;
            staker.bump = ctx.bumps.staker;
        } else {
            if current_time < staker.lock_end_timestamp {
                staker.lock_end_timestamp = current_time + staking_vault.staking_period_seconds;
            }
        }
        
        staker.staked_amount = staker.staked_amount.checked_add(amount).unwrap();
        staking_vault.total_staked = staking_vault.total_staked.checked_add(amount).unwrap();
        
        emit!(TokensStaked {
            staker: ctx.accounts.user.key(),
            amount,
            timestamp: get_current_timestamp(),
            total_staked: staker.staked_amount,
        });
        
        Ok(())
    }

    pub fn unstake(ctx: Context<Unstake>, amount: u64) -> Result<()> {
        require!(amount > 0, StakingError::CannotUnstakeZero);
        
        let current_time = get_current_timestamp();
        
        require!(
            ctx.accounts.staker.staked_amount >= amount,
            StakingError::InsufficientStakedBalance
        );
        require!(
            current_time >= ctx.accounts.staker.lock_end_timestamp,
            StakingError::StakingPeriodNotEnded
        );
        
        let bump = ctx.accounts.staking_vault.bump;
        let seeds = &[b"staking_vault_v4".as_ref(), &[bump]];
        let signer_seeds = &[&seeds[..]];
        
        let cpi_accounts = Transfer {
            from: ctx.accounts.staking_vault_token_account.to_account_info(),
            to: ctx.accounts.user_token_account.to_account_info(),
            authority: ctx.accounts.staking_vault.to_account_info(),
        };
        let cpi_program = ctx.accounts.token_program.to_account_info();
        let cpi_ctx = CpiContext::new_with_signer(cpi_program, cpi_accounts, signer_seeds);
        
        token::transfer(cpi_ctx, amount)?;
        
        let staker = &mut ctx.accounts.staker;
        let staking_vault = &mut ctx.accounts.staking_vault;
        
        staker.staked_amount = staker.staked_amount.checked_sub(amount).unwrap();
        staking_vault.total_staked = staking_vault.total_staked.checked_sub(amount).unwrap();
        
        emit!(TokensUnstaked {
            staker: ctx.accounts.user.key(),
            amount,
            timestamp: get_current_timestamp(),
            remaining_staked: staker.staked_amount,
        });
        
        Ok(())
    }

    pub fn claim_rewards(ctx: Context<ClaimRewards>) -> Result<()> {
        let current_time = get_current_timestamp();
        let staking_duration = current_time - ctx.accounts.staker.last_claim_timestamp;
        
        require!(staking_duration > 0, StakingError::InvalidRewardCalculation);
        require!(ctx.accounts.staker.staked_amount > 0, StakingError::InsufficientStakedBalance);
        
        let reward_amount = calculate_rewards(
            ctx.accounts.staker.staked_amount,
            staking_duration,
            ctx.accounts.staking_vault.reward_rate_per_second,
        )?;
        
        require!(reward_amount > 0, StakingError::InsufficientRewards);
        
        let bump = ctx.accounts.staking_vault.bump;
        let seeds = &[b"staking_vault_v4".as_ref(), &[bump]];
        let signer_seeds = &[&seeds[..]];
        
        let cpi_accounts = Transfer {
            from: ctx.accounts.staking_vault_token_account.to_account_info(),
            to: ctx.accounts.user_token_account.to_account_info(),
            authority: ctx.accounts.staking_vault.to_account_info(),
        };
        let cpi_program = ctx.accounts.token_program.to_account_info();
        let cpi_ctx = CpiContext::new_with_signer(cpi_program, cpi_accounts, signer_seeds);
        
        token::transfer(cpi_ctx, reward_amount)?;
        
        let staker = &mut ctx.accounts.staker;
        staker.last_claim_timestamp = current_time;
        
        emit!(RewardsClaimed {
            staker: ctx.accounts.user.key(),
            reward_amount,
            timestamp: current_time,
            staking_duration,
        });
        
        Ok(())
    }

    pub fn emergency_unstake(ctx: Context<EmergencyUnstake>, amount: u64) -> Result<()> {
        require!(amount > 0, StakingError::CannotUnstakeZero);
        
        let current_time = get_current_timestamp();
        
        require!(
            ctx.accounts.staker.staked_amount >= amount,
            StakingError::InsufficientStakedBalance
        );
        
        let penalty_amount = (amount * ctx.accounts.staking_vault.emergency_penalty_percentage) / 100;
        let user_receives = amount - penalty_amount;
        
        let bump = ctx.accounts.staking_vault.bump;
        let seeds = &[b"staking_vault_v4".as_ref(), &[bump]];
        let signer_seeds = &[&seeds[..]];
        
        let cpi_accounts = Transfer {
            from: ctx.accounts.staking_vault_token_account.to_account_info(),
            to: ctx.accounts.user_token_account.to_account_info(),
            authority: ctx.accounts.staking_vault.to_account_info(),
        };
        let cpi_program = ctx.accounts.token_program.to_account_info();
        let cpi_ctx = CpiContext::new_with_signer(cpi_program, cpi_accounts, signer_seeds);
        
        token::transfer(cpi_ctx, user_receives)?;
        
        let staker = &mut ctx.accounts.staker;
        let staking_vault = &mut ctx.accounts.staking_vault;
        
        staker.staked_amount = staker.staked_amount.checked_sub(amount).unwrap();
        staking_vault.total_staked = staking_vault.total_staked.checked_sub(amount).unwrap();
        
        emit!(EmergencyUnstaked {
            staker: ctx.accounts.user.key(),
            amount,
            penalty_amount,
            user_received: user_receives,
            timestamp: current_time,
            remaining_staked: staker.staked_amount,
        });
        
        Ok(())
    }

    pub fn pause_staking(ctx: Context<PauseStaking>) -> Result<()> {
        let staking_vault = &mut ctx.accounts.staking_vault;
        
        require!(
            ctx.accounts.admin.key() == staking_vault.admin,
            StakingError::UnauthorizedAdmin
        );
        
        staking_vault.is_paused = true;
        
        emit!(StakingPaused {
            admin: ctx.accounts.admin.key(),
            timestamp: get_current_timestamp(),
        });
        
        Ok(())
    }

    pub fn resume_staking(ctx: Context<ResumeStaking>) -> Result<()> {
        let staking_vault = &mut ctx.accounts.staking_vault;
        
        require!(
            ctx.accounts.admin.key() == staking_vault.admin,
            StakingError::UnauthorizedAdmin
        );
        
        staking_vault.is_paused = false;
        
        emit!(StakingResumed {
            admin: ctx.accounts.admin.key(),
            timestamp: get_current_timestamp(),
        });
        
        Ok(())
    }

    pub fn update_staking_period(
        ctx: Context<UpdateStakingPeriod>,
        new_period_seconds: i64,
    ) -> Result<()> {
        let staking_vault = &mut ctx.accounts.staking_vault;
        
        require!(
            ctx.accounts.admin.key() == staking_vault.admin,
            StakingError::UnauthorizedAdmin
        );
        
        let old_period = staking_vault.staking_period_seconds;
        staking_vault.staking_period_seconds = new_period_seconds;
        
        emit!(StakingPeriodUpdated {
            admin: ctx.accounts.admin.key(),
            old_period_seconds: old_period,
            new_period_seconds,
            timestamp: get_current_timestamp(),
        });
        
        Ok(())
    }

    pub fn update_reward_rate(
        ctx: Context<UpdateRewardRate>,
        new_reward_rate_per_second: u64,
    ) -> Result<()> {
        let staking_vault = &mut ctx.accounts.staking_vault;
        
        require!(
            ctx.accounts.admin.key() == staking_vault.admin,
            StakingError::UnauthorizedAdmin
        );
        
        // Validate new reward rate - should not exceed 10% per year
        let max_reward_rate_per_second = 4; // Slightly above 10% to account for rounding
        require!(
            new_reward_rate_per_second <= max_reward_rate_per_second,
            StakingError::InvalidRewardCalculation
        );
        
        let old_rate = staking_vault.reward_rate_per_second;
        staking_vault.reward_rate_per_second = new_reward_rate_per_second;
        
        emit!(RewardRateUpdated {
            admin: ctx.accounts.admin.key(),
            old_reward_rate_per_second: old_rate,
            new_reward_rate_per_second,
            timestamp: get_current_timestamp(),
        });
        
        Ok(())
    }

    pub fn fund_contract(ctx: Context<FundContract>, amount: u64) -> Result<()> {
        require!(amount > 0, StakingError::CannotStakeZero);
        
        let staking_vault = &mut ctx.accounts.staking_vault;
        
        require!(
            ctx.accounts.admin.key() == staking_vault.admin,
            StakingError::UnauthorizedAdmin
        );
        
        // Transfer tokens from admin to contract
        transfer_tokens(
            &ctx.accounts.user_token_account,
            &ctx.accounts.staking_vault_token_account,
            &ctx.accounts.admin,
            amount,
            &ctx.accounts.token_program,
        )?;
        
        emit!(ContractFunded {
            admin: ctx.accounts.admin.key(),
            amount,
            timestamp: get_current_timestamp(),
        });
        
        Ok(())
    }
}

// Instruction contexts
#[derive(Accounts)]
pub struct InitializeStaking<'info> {
    #[account(
        init,
        payer = admin,
        space = 8 + 32 + 32 + 8 + 8 + 8 + 8 + 8 + 1 + 1,
        seeds = [b"staking_vault_v4"],
        bump
    )]
    pub staking_vault: Account<'info, StakingVault>,
    
    #[account(
        init,
        payer = admin,
        space = 8 + 32 + 1,
        seeds = [b"admin_config_v4"],
        bump
    )]
    pub admin_config: Account<'info, AdminConfig>,
    
    #[account(
        init,
        payer = admin,
        seeds = [b"staking_vault_token_account", staking_vault.key().as_ref()],
        bump,
        token::mint = token_mint,
        token::authority = staking_vault,
    )]
    pub staking_vault_token_account: Account<'info, TokenAccount>,
    
    #[account(mut)]
    pub admin: Signer<'info>,
    
    pub token_mint: Account<'info, Mint>,
    
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Stake<'info> {
    #[account(
        mut,
        seeds = [b"staking_vault_v4"],
        bump = staking_vault.bump,
    )]
    pub staking_vault: Account<'info, StakingVault>,
    
    #[account(
        mut,
        seeds = [b"staking_vault_token_account", staking_vault.key().as_ref()],
        bump,
        constraint = staking_vault_token_account.mint == staking_vault.token_mint,
    )]
    pub staking_vault_token_account: Account<'info, TokenAccount>,
    
    #[account(
        init_if_needed,
        payer = user,
        space = 8 + 32 + 8 + 8 + 8 + 8 + 1,
        seeds = [b"staker", user.key().as_ref()],
        bump
    )]
    pub staker: Account<'info, Staker>,
    
    #[account(mut)]
    pub user: Signer<'info>,
    
    #[account(
        mut,
        constraint = user_token_account.owner == user.key(),
        constraint = user_token_account.mint == staking_vault.token_mint,
    )]
    pub user_token_account: Account<'info, TokenAccount>,
    
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Unstake<'info> {
    #[account(
        mut,
        seeds = [b"staking_vault_v4"],
        bump = staking_vault.bump,
    )]
    pub staking_vault: Account<'info, StakingVault>,
    
    #[account(
        mut,
        seeds = [b"staking_vault_token_account", staking_vault.key().as_ref()],
        bump,
        constraint = staking_vault_token_account.mint == staking_vault.token_mint,
    )]
    pub staking_vault_token_account: Account<'info, TokenAccount>,
    
    #[account(
        mut,
        seeds = [b"staker", user.key().as_ref()],
        bump = staker.bump,
        constraint = staker.staker == user.key(),
    )]
    pub staker: Account<'info, Staker>,
    
    #[account(mut)]
    pub user: Signer<'info>,
    
    #[account(
        mut,
        constraint = user_token_account.owner == user.key(),
        constraint = user_token_account.mint == staking_vault.token_mint,
    )]
    pub user_token_account: Account<'info, TokenAccount>,
    
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct ClaimRewards<'info> {
    #[account(
        mut,
        seeds = [b"staking_vault_v4"],
        bump = staking_vault.bump,
    )]
    pub staking_vault: Account<'info, StakingVault>,
    
    #[account(
        mut,
        seeds = [b"staking_vault_token_account", staking_vault.key().as_ref()],
        bump,
        constraint = staking_vault_token_account.mint == staking_vault.token_mint,
    )]
    pub staking_vault_token_account: Account<'info, TokenAccount>,
    
    #[account(
        mut,
        seeds = [b"staker", user.key().as_ref()],
        bump = staker.bump,
        constraint = staker.staker == user.key(),
    )]
    pub staker: Account<'info, Staker>,
    
    #[account(mut)]
    pub user: Signer<'info>,
    
    #[account(
        mut,
        constraint = user_token_account.owner == user.key(),
        constraint = user_token_account.mint == staking_vault.token_mint,
    )]
    pub user_token_account: Account<'info, TokenAccount>,
    
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct EmergencyUnstake<'info> {
    #[account(
        mut,
        seeds = [b"staking_vault_v4"],
        bump = staking_vault.bump,
    )]
    pub staking_vault: Account<'info, StakingVault>,
    
    #[account(
        mut,
        seeds = [b"staking_vault_token_account", staking_vault.key().as_ref()],
        bump,
        constraint = staking_vault_token_account.mint == staking_vault.token_mint,
    )]
    pub staking_vault_token_account: Account<'info, TokenAccount>,
    
    #[account(
        mut,
        seeds = [b"staker", user.key().as_ref()],
        bump = staker.bump,
        constraint = staker.staker == user.key(),
    )]
    pub staker: Account<'info, Staker>,
    
    #[account(mut)]
    pub user: Signer<'info>,
    
    #[account(
        mut,
        constraint = user_token_account.owner == user.key(),
        constraint = user_token_account.mint == staking_vault.token_mint,
    )]
    pub user_token_account: Account<'info, TokenAccount>,
    
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct PauseStaking<'info> {
    #[account(
        mut,
        seeds = [b"staking_vault_v4"],
        bump = staking_vault.bump,
    )]
    pub staking_vault: Account<'info, StakingVault>,
    
    #[account(mut)]
    pub admin: Signer<'info>,
}

#[derive(Accounts)]
pub struct ResumeStaking<'info> {
    #[account(
        mut,
        seeds = [b"staking_vault_v4"],
        bump = staking_vault.bump,
    )]
    pub staking_vault: Account<'info, StakingVault>,
    
    #[account(mut)]
    pub admin: Signer<'info>,
}

#[derive(Accounts)]
pub struct UpdateStakingPeriod<'info> {
    #[account(
        mut,
        seeds = [b"staking_vault_v4"],
        bump = staking_vault.bump,
    )]
    pub staking_vault: Account<'info, StakingVault>,
    
    #[account(mut)]
    pub admin: Signer<'info>,
}

#[derive(Accounts)]
pub struct UpdateRewardRate<'info> {
    #[account(
        mut,
        seeds = [b"staking_vault_v4"],
        bump = staking_vault.bump,
    )]
    pub staking_vault: Account<'info, StakingVault>,
    
    #[account(mut)]
    pub admin: Signer<'info>,
}

#[derive(Accounts)]
pub struct FundContract<'info> {
    #[account(
        mut,
        seeds = [b"staking_vault_v4"],
        bump = staking_vault.bump,
    )]
    pub staking_vault: Account<'info, StakingVault>,
    
    #[account(
        mut,
        seeds = [b"staking_vault_token_account", staking_vault.key().as_ref()],
        bump,
        constraint = staking_vault_token_account.mint == staking_vault.token_mint,
    )]
    pub staking_vault_token_account: Account<'info, TokenAccount>,
    
    #[account(mut)]
    pub admin: Signer<'info>,
    
    #[account(
        mut,
        constraint = user_token_account.owner == admin.key(),
        constraint = user_token_account.mint == staking_vault.token_mint,
    )]
    pub user_token_account: Account<'info, TokenAccount>,
    
    pub token_program: Program<'info, Token>,
}