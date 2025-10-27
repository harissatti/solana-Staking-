use anchor_lang::prelude::*;

#[event]
pub struct StakingInitialized {
    pub admin: Pubkey,
    pub staking_vault: Pubkey,
    pub token_mint: Pubkey,
    pub timestamp: i64,
}

#[event]
pub struct TokensStaked {
    pub staker: Pubkey,
    pub amount: u64,
    pub timestamp: i64,
    pub total_staked: u64,
}

#[event]
pub struct TokensUnstaked {
    pub staker: Pubkey,
    pub amount: u64,
    pub timestamp: i64,
    pub remaining_staked: u64,
}

#[event]
pub struct RewardsClaimed {
    pub staker: Pubkey,
    pub reward_amount: u64,
    pub timestamp: i64,
    pub staking_duration: i64,
}

#[event]
pub struct EmergencyUnstaked {
    pub staker: Pubkey,
    pub amount: u64,
    pub penalty_amount: u64,
    pub user_received: u64,
    pub timestamp: i64,
    pub remaining_staked: u64,
}

#[event]
pub struct StakingPaused {
    pub admin: Pubkey,
    pub timestamp: i64,
}

#[event]
pub struct StakingResumed {
    pub admin: Pubkey,
    pub timestamp: i64,
}

#[event]
pub struct StakingPeriodUpdated {
    pub admin: Pubkey,
    pub old_period_seconds: i64,
    pub new_period_seconds: i64,
    pub timestamp: i64,
}

#[event]
pub struct RewardRateUpdated {
    pub admin: Pubkey,
    pub old_reward_rate_per_second: u64,
    pub new_reward_rate_per_second: u64,
    pub timestamp: i64,
}

#[event]
pub struct ContractFunded {
    pub admin: Pubkey,
    pub amount: u64,
    pub timestamp: i64,
}