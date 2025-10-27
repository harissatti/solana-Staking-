// Utility functions for contract interactions
import { PublicKey } from '@solana/web3.js';
import { TOKEN_PROGRAM_ID } from '@solana/spl-token';

// Contract constants
export const PROGRAM_ID = new PublicKey("DzpTTWHDcHHC4Wm3ADhmDrvmoPzuc9qLnQFuiFbnFKrm");
export const TOKEN_MINT = new PublicKey("HbSDMuBHvAQHKihtXRguKT6EpuSqqDvKz1n145wvb7ik");

// PDA derivation functions
export const getStakingVaultPDA = () => {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("staking_vault_v4")],
    PROGRAM_ID
  );
};

export const getAdminConfigPDA = () => {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("admin_config_v4")],
    PROGRAM_ID
  );
};

export const getStakerPDA = (userPublicKey) => {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("staker"), userPublicKey.toBuffer()],
    PROGRAM_ID
  );
};

export const getStakingVaultTokenAccountPDA = () => {
  const [stakingVaultPDA] = getStakingVaultPDA();
  return PublicKey.findProgramAddressSync(
    [stakingVaultPDA.toBuffer(), TOKEN_PROGRAM_ID.toBuffer(), TOKEN_MINT.toBuffer()],
    TOKEN_PROGRAM_ID
  );
};

// Helper function to convert tokens to lamports (9 decimals)
export const tokensToLamports = (tokens) => {
  return Math.floor(tokens * 1e9);
};

// Helper function to convert lamports to tokens (9 decimals)
export const lamportsToTokens = (lamports) => {
  return lamports / 1e9;
};

// Format number with decimals (9 decimals)
export const formatTokens = (amount, decimals = 2) => {
  return (amount / 1e9).toFixed(decimals);
};
