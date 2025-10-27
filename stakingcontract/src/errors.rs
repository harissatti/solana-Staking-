use anchor_lang::prelude::*;

#[error_code]
pub enum StakingError {
    #[msg("Insufficient staked balance")]
    InsufficientStakedBalance,
    
    #[msg("Unauthorized: Only admin can perform this action")]
    UnauthorizedAdmin,
    
    #[msg("Staking vault not initialized")]
    StakingVaultNotInitialized,
    
    #[msg("Staker account not found")]
    StakerAccountNotFound,
    
    #[msg("Invalid token mint")]
    InvalidTokenMint,
    
    #[msg("Insufficient rewards to claim")]
    InsufficientRewards,
    
    #[msg("Staking vault already initialized")]
    StakingVaultAlreadyInitialized,
    
    #[msg("Invalid reward calculation")]
    InvalidRewardCalculation,
    
    #[msg("Cannot unstake zero amount")]
    CannotUnstakeZero,
    
    #[msg("Cannot stake zero amount")]
    CannotStakeZero,
    
    #[msg("Staking is currently paused")]
    StakingPaused,
    
    #[msg("Insufficient stake amount - minimum required")]
    InsufficientStakeAmount,
    
    #[msg("Staking period has not ended yet")]
    StakingPeriodNotEnded,
}