import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { ConnectionProvider, WalletProvider, useConnection, useWallet } from '@solana/wallet-adapter-react';
import { WalletModalProvider, WalletMultiButton } from '@solana/wallet-adapter-react-ui';
import { PhantomWalletAdapter, SolflareWalletAdapter } from '@solana/wallet-adapter-wallets';
import { clusterApiUrl, PublicKey, SystemProgram, Keypair, Transaction } from '@solana/web3.js';
import { AnchorProvider, Program, BN } from '@coral-xyz/anchor';
import { TOKEN_PROGRAM_ID, getAssociatedTokenAddress, getAccount } from '@solana/spl-token';
import stakingContract from './stakingcontract.json';

// Import wallet adapter CSS
import '@solana/wallet-adapter-react-ui/styles.css';
import './App.css';

// Constants
const PROGRAM_ID = new PublicKey("DzpTTWHDcHHC4Wm3ADhmDrvmoPzuc9qLnQFuiFbnFKrm");
const TOKEN_MINT = new PublicKey("HbSDMuBHvAQHKihtXRguKT6EpuSqqDvKz1n145wvb7ik");

function App() {
  // Wallet adapters
  const wallets = useMemo(
    () => [
      new PhantomWalletAdapter(),
      new SolflareWalletAdapter(),
    ],
    []
  );
  return (
    <ConnectionProvider endpoint={clusterApiUrl('devnet')}>
      <WalletProvider wallets={wallets} autoConnect>
        <WalletModalProvider>
          <StakingApp />
        </WalletModalProvider>
      </WalletProvider>
    </ConnectionProvider>
  );
}

function StakingApp() {
  const { connection } = useConnection();
  const { publicKey, signTransaction, signAllTransactions } = useWallet();
  const [program, setProgram] = useState(null);
  const [userTokenBalance, setUserTokenBalance] = useState(0);
  const [userStakedAmount, setUserStakedAmount] = useState(0);
  const [userRewards, setUserRewards] = useState(0);
  const [stakingVault, setStakingVault] = useState(null);
  const [stakerAccount, setStakerAccount] = useState(null);
  const [contractTokenBalance, setContractTokenBalance] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const lastFetchTimeRef = useRef(0);
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [lastUpdateTime, setLastUpdateTime] = useState(null);
  const [pendingTransactions, setPendingTransactions] = useState(new Set());
  const transactionTimeoutRef = useRef(null);
  const isTransactionInProgress = useRef(false);

  // Form states
  const [stakeAmount, setStakeAmount] = useState('');
  const [unstakeAmount, setUnstakeAmount] = useState('');
  const [emergencyUnstakeAmount, setEmergencyUnstakeAmount] = useState('');
  const [newRewardRate, setNewRewardRate] = useState('');
  const [newStakingPeriod, setNewStakingPeriod] = useState('');
  const [fundAmount, setFundAmount] = useState('');

  // Initialize provider and program
  useEffect(() => {
    if (publicKey && signTransaction) {
      const anchorProvider = new AnchorProvider(connection, { publicKey, signTransaction, signAllTransactions }, {});
      setProgram(new Program(stakingContract, anchorProvider));
    }
  }, [publicKey, signTransaction, signAllTransactions, connection]);

  // Professional transaction handler with manual transaction flow
  const executeTransaction = async (transactionFunction, transactionType, params = {}) => {
    const transactionId = `${transactionType}_${Date.now()}_${Math.random()}`;
    
    // Check if any transaction is already in progress
    if (isTransactionInProgress.current) {
      console.log(`⚠️ Another transaction is already in progress, skipping ${transactionType}...`);
      return;
    }

    // Check if this specific transaction type is already pending
    if (pendingTransactions.has(transactionType)) {
      console.log(`⚠️ Transaction ${transactionType} already pending, skipping...`);
      return;
    }

    try {
      // Set global transaction flag
      isTransactionInProgress.current = true;
      setLoading(true);
      setError(null);
      
      // Add to pending transactions
      setPendingTransactions(prev => new Set([...prev, transactionType]));
      
      console.log(`🚀 Executing ${transactionType} transaction...`);
      
      // Get fresh blockhash
      const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("finalized");
      
      // Execute the transaction with manual transaction flow
      let result;
      try {
        result = await transactionFunction(blockhash, lastValidBlockHeight);
      } catch (error) {
        console.log(`⚠️ Transaction failed:`, error.message);
        
        // Handle specific error types
        if (error.message.includes('already been processed')) {
          console.log(`✅ Transaction ${transactionType} was already processed successfully`);
          await fetchUserData(); // Refresh data
          return; // Transaction was successful, just duplicate submission
        }
        
        if (error.message.includes('insufficient funds')) {
          throw new Error('Insufficient funds for transaction');
        }
        
        if (error.message.includes('User rejected') || error.message.includes('User declined')) {
          throw new Error('Transaction was cancelled by user');
        }
        
        if (error.message.includes('Unauthorized') || error.message.includes('unauthorized')) {
          throw new Error('Unauthorized: You are not the admin of this contract');
        }
        
        // Re-throw other errors
        throw error;
      }
      
      console.log(`✅ Transaction ${transactionType} successful:`, result);
      
      // Wait for confirmation
      if (result) {
        console.log(`⏳ Waiting for transaction confirmation...`);
        await connection.confirmTransaction(
          {
            signature: result,
            blockhash,
            lastValidBlockHeight,
          },
          "confirmed"
        );
        console.log(`✅ Transaction confirmed on blockchain`);
      }
      
      // Wait a moment for blockchain to process the transaction
      await new Promise(resolve => setTimeout(resolve, 1000));
      
      // Refresh data after successful transaction
      await fetchUserData(true);
      
    } catch (error) {
      console.error(`❌ Transaction ${transactionType} failed:`, error);
      
      // Provide user-friendly error messages
      let userMessage = error.message;
      if (error.message.includes('already been processed')) {
        userMessage = 'Transaction was already processed successfully';
      } else if (error.message.includes('insufficient funds')) {
        userMessage = 'Insufficient funds for this transaction';
      } else if (error.message.includes('User rejected') || error.message.includes('User declined')) {
        userMessage = 'Transaction was cancelled by user';
      } else if (error.message.includes('Unauthorized') || error.message.includes('unauthorized')) {
        userMessage = 'Unauthorized: You are not the admin of this contract';
      } else if (error.message.includes('blockhash not found')) {
        userMessage = 'Transaction expired, please try again';
      }
      
      setError(userMessage);
    } finally {
      setLoading(false);
      isTransactionInProgress.current = false;
      // Remove from pending transactions
      setPendingTransactions(prev => {
        const newSet = new Set(prev);
        newSet.delete(transactionType);
        return newSet;
      });
    }
  };

  const fetchUserData = useCallback(async (forceRefresh = false) => {
    // Allow force refresh to bypass debounce and loading checks
    if (!forceRefresh) {
      if (loading) return; // Prevent multiple simultaneous calls
      
      // Debounce: Don't fetch more than once every 2 seconds
      const now = Date.now();
      if (now - lastFetchTimeRef.current < 2000) return;
    }
    
    try {
      setLoading(true);
      setError(null);
      lastFetchTimeRef.current = Date.now();

      // Get user token balance
      const userTokenAccount = await getAssociatedTokenAddress(TOKEN_MINT, publicKey);
      try {
        const tokenAccountInfo = await getAccount(connection, userTokenAccount);
        setUserTokenBalance(Number(tokenAccountInfo.amount));
      } catch (e) {
        setUserTokenBalance(0);
      }

      // Get staking vault data
      const [stakingVaultPDA] = PublicKey.findProgramAddressSync(
        [Buffer.from("staking_vault_v4")],
        PROGRAM_ID
      );

      let vaultAccount = null;
      let stakerData = null;

      try {
        console.log("🔍 Fetching staking vault...");
        console.log("Staking vault PDA:", stakingVaultPDA.toString());
        vaultAccount = await program.account.stakingVault.fetch(stakingVaultPDA);
        console.log("✅ Staking vault fetched successfully:", vaultAccount);
        setStakingVault(vaultAccount);
        
        // Get contract token balance
        const [stakingVaultTokenAccount] = PublicKey.findProgramAddressSync(
          [Buffer.from("staking_vault_token_account"), stakingVaultPDA.toBuffer()],
          PROGRAM_ID
        );
        
        try {
          const tokenAccountInfo = await getAccount(connection, stakingVaultTokenAccount);
          setContractTokenBalance(Number(tokenAccountInfo.amount));
        } catch (e) {
          setContractTokenBalance(0);
        }
      } catch (e) {
        console.log("❌ Staking vault not initialized yet or error:", e.message);
        console.log("Error details:", e);
      }

      // Get staker account data
      const [stakerPDA] = PublicKey.findProgramAddressSync(
        [Buffer.from("staker"), publicKey.toBuffer()],
        PROGRAM_ID
      );

      try {
        console.log("🔍 Fetching staker account...");
        console.log("Staker PDA:", stakerPDA.toString());
        stakerData = await program.account.staker.fetch(stakerPDA);
        console.log("✅ Staker account fetched successfully:", stakerData);
        setStakerAccount(stakerData);
        setUserStakedAmount(Number(stakerData.stakedAmount));
        
        // Calculate rewards using the fetched data directly
        if (vaultAccount && stakerData) {
          const currentTime = Math.floor(Date.now() / 1000);
          const timeSinceLastClaim = currentTime - Number(stakerData.lastClaimTimestamp);
          const rewardRate = Number(vaultAccount.rewardRatePerSecond);
          const stakedAmount = Number(stakerData.stakedAmount);
          const totalStaked = Number(vaultAccount.totalStaked);
          
          console.log("🔍 Reward Calculation Debug:");
          console.log("Current time:", currentTime);
          console.log("Last claim time:", Number(stakerData.lastClaimTimestamp));
          console.log("Time since last claim:", timeSinceLastClaim, "seconds");
          console.log("Reward rate (raw):", rewardRate);
          console.log("Reward rate (tokens/sec):", (rewardRate / 1e9).toFixed(9));
          console.log("Reward rate (tokens/day):", (rewardRate / 1e9 * 86400).toFixed(6));
          console.log("Your staked amount (raw):", stakedAmount);
          console.log("Your staked amount (tokens):", (stakedAmount / 1e9).toFixed(2), "tokens");
          
          // Contract formula with reward cap (same as contract)
          const calculatedRewards = stakedAmount * rewardRate * timeSinceLastClaim;
          
          // Apply the same 10% per year cap as the contract
          const maxRewardPerYear = stakedAmount / 10; // 10% of staked amount
          const maxRewardForDuration = (maxRewardPerYear * timeSinceLastClaim) / 31536000; // 31536000 seconds per year
          
          const cappedReward = calculatedRewards > maxRewardForDuration ? maxRewardForDuration : calculatedRewards;
          const rewardTokens = cappedReward / 1e9;
          
          console.log("Raw calculation:", calculatedRewards.toLocaleString());
          console.log("Max reward for duration:", maxRewardForDuration.toLocaleString());
          console.log("Capped reward (raw):", cappedReward.toLocaleString());
          console.log("Final reward (tokens):", rewardTokens.toFixed(9), "tokens");
          setUserRewards(rewardTokens); // Store as token units for display
        } else {
          console.log("❌ Missing staking vault or staker data");
          console.log("Staking vault exists:", !!vaultAccount);
          console.log("Staker data exists:", !!stakerData);
          if (vaultAccount) {
            console.log("Staking vault data:", vaultAccount);
          }
          if (stakerData) {
            console.log("Staker data:", stakerData);
          }
          setUserRewards(0);
        }
      } catch (e) {
        console.log("❌ Staker account not found or error:", e.message);
        console.log("Error details:", e);
        setStakerAccount(null);
        setUserStakedAmount(0);
        setUserRewards(0);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
      setLastUpdateTime(new Date());
    }
  }, [program, publicKey, connection]);

  // Fetch user data
  useEffect(() => {
    if (program && publicKey) {
      fetchUserData();
    }
  }, [program, publicKey, fetchUserData]);

  // Auto-refresh rewards every 10 seconds when auto-refresh is enabled
  useEffect(() => {
    if (!autoRefresh || !program || !publicKey) return;

    const interval = setInterval(() => {
      console.log("🔄 Auto-refreshing rewards...");
      fetchUserData(true); // Force refresh to bypass debounce
    }, 10000); // Refresh every 10 seconds

    return () => clearInterval(interval);
  }, [autoRefresh, program, publicKey, fetchUserData]);

  // Initialize staking
  const initializeStaking = async () => {
    console.log("🚀 Initialize staking clicked!");
    console.log("Program:", !!program);
    console.log("PublicKey:", !!publicKey);
    console.log("StakingVault:", stakingVault);
    
    if (!program || !publicKey) {
      console.log("❌ Missing program or publicKey");
      return;
    }

    try {
      console.log("🔄 Starting initialization...");
      setLoading(true);
      setError(null);

      const [stakingVaultPDA] = PublicKey.findProgramAddressSync(
        [Buffer.from("staking_vault_v4")],
        PROGRAM_ID
      );

      const [adminConfigPDA] = PublicKey.findProgramAddressSync(
        [Buffer.from("admin_config_v4")],
        PROGRAM_ID
      );

      // The contract will create a PDA token account
      const [stakingVaultTokenAccount] = PublicKey.findProgramAddressSync(
        [Buffer.from("staking_vault_token_account"), stakingVaultPDA.toBuffer()],
        PROGRAM_ID
      );
      
      console.log("📋 PDAs generated:");
      console.log("StakingVaultPDA:", stakingVaultPDA.toString());
      console.log("AdminConfigPDA:", adminConfigPDA.toString());
      console.log("StakingVaultTokenAccount:", stakingVaultTokenAccount.toString());

      // First, create the token account if it doesn't exist
      try {
        await getAccount(connection, stakingVaultTokenAccount);
        console.log("✅ Token account already exists");
      } catch (e) {
        console.log("🔄 Creating token account...");
        // The token account will be created by the contract
      }

      console.log("🔄 Calling initializeStaking method...");
      const tx = await program.methods
        .initializeStaking(
          new BN(1), // reward_rate_per_second (1 raw unit per second = 0.000000001 tokens/sec) - TOO HIGH!
          new BN(10000000000), // min_stake_amount (10 token with 9 decimals)
          new BN(200), // staking_period_seconds (200 seconds)
          new BN(10) // emergency_penalty_percentage (10%)
        )
        .accounts({
          stakingVault: stakingVaultPDA,
          adminConfig: adminConfigPDA,
          stakingVaultTokenAccount: stakingVaultTokenAccount,
          admin: publicKey,
          tokenMint: TOKEN_MINT,
          tokenProgram: TOKEN_PROGRAM_ID,
          systemProgram: SystemProgram.programId,
        })
        .rpc();

      console.log("✅ Staking initialized successfully:", tx);
      await fetchUserData(true);
    } catch (err) {
      console.error("❌ Error during initialization:", err);
      console.error("Error message:", err.message);
      console.error("Error stack:", err.stack);
      setError(err.message);
    } finally {
      console.log("🏁 Initialization process completed");
      setLoading(false);
    }
  };

  // Stake tokens
  const stakeTokens = async () => {
    if (!program || !publicKey || !stakeAmount) return;

    const amount = parseFloat(stakeAmount) * 1e9; // Convert to token units (9 decimals)
    
    await executeTransaction(async (blockhash, lastValidBlockHeight) => {
      const [stakingVaultPDA] = PublicKey.findProgramAddressSync(
        [Buffer.from("staking_vault_v4")],
        PROGRAM_ID
      );

      const [stakerPDA] = PublicKey.findProgramAddressSync(
        [Buffer.from("staker"), publicKey.toBuffer()],
        PROGRAM_ID
      );

      const [stakingVaultTokenAccount] = PublicKey.findProgramAddressSync(
        [Buffer.from("staking_vault_token_account"), stakingVaultPDA.toBuffer()],
        PROGRAM_ID
      );

      const userTokenAccount = await getAssociatedTokenAddress(TOKEN_MINT, publicKey);

      // Create instruction
      const ix = await program.methods
        .stake(new BN(amount))
        .accounts({
          stakingVault: stakingVaultPDA,
          stakingVaultTokenAccount: stakingVaultTokenAccount,
          staker: stakerPDA,
          user: publicKey,
          userTokenAccount: userTokenAccount,
          tokenProgram: TOKEN_PROGRAM_ID,
          systemProgram: SystemProgram.programId,
        })
        .instruction();

      // Create transaction
      const tx = new Transaction({
        recentBlockhash: blockhash,
        feePayer: publicKey,
      }).add(ix);

      // Send transaction
      const txSignature = await signTransaction(tx);
      const result = await connection.sendRawTransaction(txSignature.serialize());

      console.log("✅ Tokens staked successfully:", result);
      setStakeAmount('');
      return result;
    }, 'stake');
  };

  // Unstake tokens
  const unstakeTokens = async () => {
    if (!program || !publicKey || !unstakeAmount) return;

    const amount = parseFloat(unstakeAmount) * 1e9;
    
    await executeTransaction(async (blockhash, lastValidBlockHeight) => {
      const [stakingVaultPDA] = PublicKey.findProgramAddressSync(
        [Buffer.from("staking_vault_v4")],
        PROGRAM_ID
      );

      const [stakerPDA] = PublicKey.findProgramAddressSync(
        [Buffer.from("staker"), publicKey.toBuffer()],
        PROGRAM_ID
      );

      const [stakingVaultTokenAccount] = PublicKey.findProgramAddressSync(
        [Buffer.from("staking_vault_token_account"), stakingVaultPDA.toBuffer()],
        PROGRAM_ID
      );

      const userTokenAccount = await getAssociatedTokenAddress(TOKEN_MINT, publicKey);

      // Create instruction
      const ix = await program.methods
        .unstake(new BN(amount))
        .accounts({
          stakingVault: stakingVaultPDA,
          stakingVaultTokenAccount: stakingVaultTokenAccount,
          staker: stakerPDA,
          user: publicKey,
          userTokenAccount: userTokenAccount,
          tokenProgram: TOKEN_PROGRAM_ID,
        })
        .instruction();

      // Create transaction
      const tx = new Transaction({
        recentBlockhash: blockhash,
        feePayer: publicKey,
      }).add(ix);

      // Send transaction
      const txSignature = await signTransaction(tx);
      const result = await connection.sendRawTransaction(txSignature.serialize());

      console.log("✅ Tokens unstaked successfully:", result);
      setUnstakeAmount('');
      return result;
    }, 'unstake');
  };

  // Claim rewards
  const claimRewards = async () => {
    if (!program || !publicKey) return;

    await executeTransaction(async (blockhash, lastValidBlockHeight) => {
      const [stakingVaultPDA] = PublicKey.findProgramAddressSync(
        [Buffer.from("staking_vault_v4")],
        PROGRAM_ID
      );

      const [stakerPDA] = PublicKey.findProgramAddressSync(
        [Buffer.from("staker"), publicKey.toBuffer()],
        PROGRAM_ID
      );

      const [stakingVaultTokenAccount] = PublicKey.findProgramAddressSync(
        [Buffer.from("staking_vault_token_account"), stakingVaultPDA.toBuffer()],
        PROGRAM_ID
      );

      const userTokenAccount = await getAssociatedTokenAddress(TOKEN_MINT, publicKey);

      // Create instruction
      const ix = await program.methods
        .claimRewards()
        .accounts({
          stakingVault: stakingVaultPDA,
          stakingVaultTokenAccount: stakingVaultTokenAccount,
          staker: stakerPDA,
          user: publicKey,
          userTokenAccount: userTokenAccount,
          tokenProgram: TOKEN_PROGRAM_ID,
        })
        .instruction();

      // Create transaction
      const tx = new Transaction({
        recentBlockhash: blockhash,
        feePayer: publicKey,
      }).add(ix);

      // Send transaction
      const txSignature = await signTransaction(tx);
      const result = await connection.sendRawTransaction(txSignature.serialize());

      console.log("✅ Rewards claimed successfully:", result);
      return result;
    }, 'claimRewards');
  };

  // Emergency unstake
  const emergencyUnstake = async () => {
    if (!program || !publicKey || !emergencyUnstakeAmount) return;

    const amount = parseFloat(emergencyUnstakeAmount) * 1e9;
    
    await executeTransaction(async (blockhash, lastValidBlockHeight) => {
      const [stakingVaultPDA] = PublicKey.findProgramAddressSync(
        [Buffer.from("staking_vault_v4")],
        PROGRAM_ID
      );

      const [stakerPDA] = PublicKey.findProgramAddressSync(
        [Buffer.from("staker"), publicKey.toBuffer()],
        PROGRAM_ID
      );

      const [stakingVaultTokenAccount] = PublicKey.findProgramAddressSync(
        [Buffer.from("staking_vault_token_account"), stakingVaultPDA.toBuffer()],
        PROGRAM_ID
      );

      const userTokenAccount = await getAssociatedTokenAddress(TOKEN_MINT, publicKey);

      // Create instruction
      const ix = await program.methods
        .emergencyUnstake(new BN(amount))
        .accounts({
          stakingVault: stakingVaultPDA,
          stakingVaultTokenAccount: stakingVaultTokenAccount,
          staker: stakerPDA,
          user: publicKey,
          userTokenAccount: userTokenAccount,
          tokenProgram: TOKEN_PROGRAM_ID,
        })
        .instruction();

      // Create transaction
      const tx = new Transaction({
        recentBlockhash: blockhash,
        feePayer: publicKey,
      }).add(ix);

      // Send transaction
      const txSignature = await signTransaction(tx);
      const result = await connection.sendRawTransaction(txSignature.serialize());

      console.log("✅ Emergency unstake successful:", result);
      setEmergencyUnstakeAmount('');
      return result;
    }, 'emergencyUnstake');
  };

  // Admin functions
  const pauseStaking = async () => {
    if (!program || !publicKey) return;

    // Check if user is admin
    if (stakingVault && stakingVault.admin.toString() !== publicKey.toString()) {
      setError('Unauthorized: Only the contract admin can pause staking');
      return;
    }

    await executeTransaction(async (blockhash, lastValidBlockHeight) => {
      const [stakingVaultPDA] = PublicKey.findProgramAddressSync(
        [Buffer.from("staking_vault_v4")],
        PROGRAM_ID
      );

      // Create instruction
      const ix = await program.methods
        .pauseStaking()
        .accounts({
          stakingVault: stakingVaultPDA,
          admin: publicKey,
        })
        .instruction();

      // Create transaction
      const tx = new Transaction({
        recentBlockhash: blockhash,
        feePayer: publicKey,
      }).add(ix);

      // Send transaction
      const txSignature = await signTransaction(tx);
      const result = await connection.sendRawTransaction(txSignature.serialize());

      console.log("✅ Staking paused successfully:", result);
      return result;
    }, 'pauseStaking');
  };

  const resumeStaking = async () => {
    if (!program || !publicKey) return;

    // Check if user is admin
    if (stakingVault && stakingVault.admin.toString() !== publicKey.toString()) {
      setError('Unauthorized: Only the contract admin can resume staking');
      return;
    }

    await executeTransaction(async (blockhash, lastValidBlockHeight) => {
      const [stakingVaultPDA] = PublicKey.findProgramAddressSync(
        [Buffer.from("staking_vault_v4")],
        PROGRAM_ID
      );

      // Create instruction
      const ix = await program.methods
        .resumeStaking()
        .accounts({
          stakingVault: stakingVaultPDA,
          admin: publicKey,
        })
        .instruction();

      // Create transaction
      const tx = new Transaction({
        recentBlockhash: blockhash,
        feePayer: publicKey,
      }).add(ix);

      // Send transaction
      const txSignature = await signTransaction(tx);
      const result = await connection.sendRawTransaction(txSignature.serialize());

      console.log("✅ Staking resumed successfully:", result);
      return result;
    }, 'resumeStaking');
  };

  const updateRewardRate = async () => {
    if (!program || !publicKey || !newRewardRate) return;

    // Check if user is admin
    if (stakingVault && stakingVault.admin.toString() !== publicKey.toString()) {
      setError('Unauthorized: Only the contract admin can update reward rate');
      return;
    }

    const rate = parseFloat(newRewardRate) * 1e9;
    
    await executeTransaction(async (blockhash, lastValidBlockHeight) => {
      const [stakingVaultPDA] = PublicKey.findProgramAddressSync(
        [Buffer.from("staking_vault_v4")],
        PROGRAM_ID
      );

      // Create instruction
      const ix = await program.methods
        .updateRewardRate(new BN(rate))
        .accounts({
          stakingVault: stakingVaultPDA,
          admin: publicKey,
        })
        .instruction();

      // Create transaction
      const tx = new Transaction({
        recentBlockhash: blockhash,
        feePayer: publicKey,
      }).add(ix);

      // Send transaction
      const txSignature = await signTransaction(tx);
      const result = await connection.sendRawTransaction(txSignature.serialize());

      console.log("✅ Reward rate updated successfully:", result);
      setNewRewardRate('');
      return result;
    }, 'updateRewardRate');
  };

  const updateStakingPeriod = async () => {
    if (!program || !publicKey || !newStakingPeriod) return;

    // Check if user is admin
    if (stakingVault && stakingVault.admin.toString() !== publicKey.toString()) {
      setError('Unauthorized: Only the contract admin can update staking period');
      return;
    }

    const period = parseInt(newStakingPeriod);
    
    await executeTransaction(async (blockhash, lastValidBlockHeight) => {
      const [stakingVaultPDA] = PublicKey.findProgramAddressSync(
        [Buffer.from("staking_vault_v4")],
        PROGRAM_ID
      );

      // Create instruction
      const ix = await program.methods
        .updateStakingPeriod(new BN(period))
        .accounts({
          stakingVault: stakingVaultPDA,
          admin: publicKey,
        })
        .instruction();

      // Create transaction
      const tx = new Transaction({
        recentBlockhash: blockhash,
        feePayer: publicKey,
      }).add(ix);

      // Send transaction
      const txSignature = await signTransaction(tx);
      const result = await connection.sendRawTransaction(txSignature.serialize());

      console.log("✅ Staking period updated successfully:", result);
      setNewStakingPeriod('');
      return result;
    }, 'updateStakingPeriod');
  };

  // Fund contract with reward tokens
  const fundContract = async () => {
    if (!program || !publicKey || !fundAmount) return;

    // Check if user is admin
    if (stakingVault && stakingVault.admin.toString() !== publicKey.toString()) {
      setError('Unauthorized: Only the contract admin can fund the contract');
      return;
    }

    const amount = parseFloat(fundAmount) * 1e9; // Convert to token units (9 decimals)
    
    await executeTransaction(async (blockhash, lastValidBlockHeight) => {
      const [stakingVaultPDA] = PublicKey.findProgramAddressSync(
        [Buffer.from("staking_vault_v4")],
        PROGRAM_ID
      );

      const [stakingVaultTokenAccount] = PublicKey.findProgramAddressSync(
        [Buffer.from("staking_vault_token_account"), stakingVaultPDA.toBuffer()],
        PROGRAM_ID
      );

      const userTokenAccount = await getAssociatedTokenAddress(TOKEN_MINT, publicKey);

      // Create instruction
      const ix = await program.methods
        .fundContract(new BN(amount))
        .accounts({
          stakingVault: stakingVaultPDA,
          stakingVaultTokenAccount: stakingVaultTokenAccount,
          admin: publicKey,
          userTokenAccount: userTokenAccount,
          tokenProgram: TOKEN_PROGRAM_ID,
        })
        .instruction();

      // Create transaction
      const tx = new Transaction({
        recentBlockhash: blockhash,
        feePayer: publicKey,
      }).add(ix);

      // Send transaction
      const txSignature = await signTransaction(tx);
      const result = await connection.sendRawTransaction(txSignature.serialize());

      console.log("✅ Contract funded successfully:", result);
      setFundAmount('');
      return result;
    }, 'fundContract');
  };

  if (!publicKey) {
    return (
      <div className="min-h-screen bg-gray-900 flex items-center justify-center">
        <div className="text-center">
          <h1 className="text-4xl font-bold text-white mb-4">Outlaw Staking</h1>
          <p className="text-gray-300 mb-8">Please connect your wallet to continue</p>
          <WalletMultiButton />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-900 text-white">
      <div className="container mx-auto px-4 py-8">
        <header className="text-center mb-8">
          <h1 className="text-4xl font-bold mb-4">Outlaw Staking Dashboard</h1>
          <p className="text-gray-300">Connected: {publicKey.toString()}</p>
          {stakingVault && (
            <div className="mt-2">
              {stakingVault.admin.toString() === publicKey.toString() ? (
                <span className="inline-flex items-center px-3 py-1 rounded-full text-sm font-medium bg-green-100 text-green-800">
                  👑 Admin
                </span>
              ) : (
                <span className="inline-flex items-center px-3 py-1 rounded-full text-sm font-medium bg-blue-100 text-blue-800">
                  👤 User
                </span>
              )}
            </div>
          )}
          <WalletMultiButton className="mt-4" />
        </header>

        {error && (
          <div className="bg-red-500 text-white p-4 rounded mb-6">
            Error: {error}
          </div>
        )}

        {loading && (
          <div className="bg-blue-500 text-white p-4 rounded mb-6">
            <div className="flex items-center">
              <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"></div>
              {pendingTransactions.size > 0 ? (
                <div>
                  <div>Processing transaction...</div>
                  <div className="text-sm opacity-75">
                    {Array.from(pendingTransactions).join(', ')}
                  </div>
                </div>
              ) : (
                'Loading...'
              )}
            </div>
          </div>
        )}

        {/* Dashboard */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
          <div className="bg-gray-800 p-6 rounded-lg">
            <h3 className="text-lg font-semibold mb-2">Wallet Balance</h3>
            <p className="text-2xl font-bold text-green-400">
              {(userTokenBalance / 1e9).toFixed(2)} tokens
            </p>
          </div>
          <div className="bg-gray-800 p-6 rounded-lg">
            <h3 className="text-lg font-semibold mb-2">Staked Amount</h3>
            <p className="text-2xl font-bold text-blue-400">
              {(userStakedAmount / 1e9).toFixed(2)} tokens
            </p>
          </div>
          <div className="bg-gray-800 p-6 rounded-lg">
            <h3 className="text-lg font-semibold mb-2">Available Rewards</h3>
            <p className="text-2xl font-bold text-yellow-400">
              {userRewards.toFixed(6)} tokens
            </p>
          </div>
        </div>

        {/* Staking Info */}
        {userStakedAmount === 0 && (
          <div className="bg-blue-600 p-4 rounded-lg mb-6">
            <div className="flex items-center">
              <div className="text-2xl mr-3">💡</div>
              <div>
                <h3 className="text-lg font-semibold text-white">How to Earn Rewards</h3>
                <p className="text-blue-100 text-sm">
                  To start earning rewards, you need to stake tokens first. Use the "Stake Tokens" section below to stake your tokens and start earning rewards!
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Rewards Section */}
        <div className="bg-gradient-to-r from-yellow-600 to-orange-600 p-6 rounded-lg mb-8">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-2xl font-bold text-white">🎁 Your Rewards</h3>
            <div className="flex items-center space-x-3">
              <button
                onClick={() => setAutoRefresh(!autoRefresh)}
                className={`px-4 py-2 rounded-lg font-semibold transition-colors ${
                  autoRefresh 
                    ? 'bg-green-600 hover:bg-green-700 text-white' 
                    : 'bg-white text-yellow-600 hover:bg-yellow-100'
                }`}
              >
                {autoRefresh ? '⏸️ Auto-Refresh ON' : '▶️ Auto-Refresh OFF'}
              </button>
              <button
                onClick={() => fetchUserData(true)}
                disabled={loading}
                className="bg-white text-yellow-600 hover:bg-yellow-100 disabled:bg-gray-300 disabled:text-gray-500 px-4 py-2 rounded-lg font-semibold transition-colors flex items-center"
              >
                {loading ? (
                  <>
                    <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-yellow-600 mr-2"></div>
                    Refreshing...
                  </>
                ) : (
                  <>
                    🔄 Refresh Now
                  </>
                )}
              </button>
            </div>
          </div>
          
          {autoRefresh && (
            <div className="mb-4 p-3 bg-white bg-opacity-20 rounded-lg">
              <p className="text-yellow-100 text-sm">
                🔄 Auto-refresh enabled - rewards update every 10 seconds
              </p>
            </div>
          )}
          
          <div className="text-center">
            <div className="bg-white bg-opacity-20 rounded-lg p-6 mb-4">
              <p className="text-5xl font-bold text-white mb-2">
                {userRewards.toFixed(6)} tokens
              </p>
              <p className="text-yellow-200 text-lg">
                Available to claim
              </p>
              {userRewards > 0 && (
                <p className="text-yellow-100 text-sm mt-2">
                  Earned from staking {(userStakedAmount / 1e9).toFixed(2)} tokens
                </p>
              )}
              {stakingVault && userStakedAmount > 0 && (
                <p className="text-yellow-200 text-xs mt-1">
                  Daily reward rate: {((Number(stakingVault.rewardRatePerSecond) / 1e9) * (userStakedAmount / 1e9) * 86400).toFixed(6)} tokens/day (for {(userStakedAmount / 1e9).toFixed(2)} tokens staked)
                </p>
              )}
              {lastUpdateTime && (
                <p className="text-yellow-200 text-xs mt-2">
                  Last updated: {lastUpdateTime.toLocaleTimeString()}
                </p>
              )}
            </div>
            
            <div className="flex flex-col sm:flex-row gap-4 justify-center">
              <button
                onClick={claimRewards}
                disabled={loading || userRewards <= 0}
                className="bg-white text-yellow-600 hover:bg-yellow-100 disabled:bg-gray-300 disabled:text-gray-500 px-8 py-3 rounded-lg font-bold text-lg transition-colors"
              >
                {loading ? 'Claiming...' : '🎁 Claim Rewards'}
              </button>
              
              {userRewards <= 0 && (
                <div className="text-yellow-200 text-sm mt-2">
                  {userStakedAmount > 0 
                    ? "No rewards available to claim yet" 
                    : "You need to stake tokens first to earn rewards"
                  }
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Staking Vault Info */}
        {stakingVault && (
          <div className="bg-gray-800 p-6 rounded-lg mb-8">
            <h3 className="text-lg font-semibold mb-4">Staking Vault Information</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <p><strong>Total Staked:</strong> {(Number(stakingVault.totalStaked) / 1e9).toFixed(2)} tokens</p>
                <p><strong>Reward Rate:</strong> {(Number(stakingVault.rewardRatePerSecond) / 1e9).toFixed(9)} tokens/sec per token ({(Number(stakingVault.rewardRatePerSecond) / 1e9 * 86400).toFixed(6)} tokens/day per token)</p>
                <p><strong>Min Stake:</strong> {(Number(stakingVault.minStakeAmount) / 1e9).toFixed(2)} tokens</p>
                <p><strong>Contract Balance:</strong> <span className="text-green-400">{(contractTokenBalance / 1e9).toFixed(2)} tokens</span></p>
              </div>
              <div>
                <p><strong>Staking Period:</strong> {Number(stakingVault.stakingPeriodSeconds)} seconds</p>
                <p><strong>Emergency Penalty:</strong> {Number(stakingVault.emergencyPenaltyPercentage)}%</p>
                <p><strong>Status:</strong> {stakingVault.isPaused ? 'Paused' : 'Active'}</p>
              </div>
            </div>
          </div>
        )}

        {/* User Staking Info */}
        {stakerAccount && (
          <div className="bg-gray-800 p-6 rounded-lg mb-8">
            <h3 className="text-lg font-semibold mb-4">Your Staking Information</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <p><strong>Staked Amount:</strong> {(Number(stakerAccount.stakedAmount) / 1e9).toFixed(2)} tokens</p>
                <p><strong>Staking Started:</strong> {new Date(Number(stakerAccount.stakingTimestamp) * 1000).toLocaleString()}</p>
                <p><strong>Last Claim:</strong> {new Date(Number(stakerAccount.lastClaimTimestamp) * 1000).toLocaleString()}</p>
              </div>
              <div>
                <p><strong>Lock End:</strong> {new Date(Number(stakerAccount.lockEndTimestamp) * 1000).toLocaleString()}</p>
                <p><strong>Can Unstake:</strong> {Date.now() / 1000 > Number(stakerAccount.lockEndTimestamp) ? 'Yes' : 'No'}</p>
              </div>
            </div>
          </div>
        )}

        {/* Action Buttons */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* User Actions */}
          <div className="bg-gray-800 p-6 rounded-lg">
            <h3 className="text-lg font-semibold mb-4">User Actions</h3>
            
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium mb-2">Stake Amount (tokens)</label>
                <input
                  type="number"
                  value={stakeAmount}
                  onChange={(e) => setStakeAmount(e.target.value)}
                  className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded text-white"
                  placeholder="Enter amount to stake"
                />
                <button
                  onClick={stakeTokens}
                  disabled={loading || !stakeAmount}
                  className="mt-2 w-full bg-blue-600 hover:bg-blue-700 disabled:bg-gray-600 px-4 py-2 rounded"
                >
                  Stake Tokens
                </button>
              </div>

              <div>
                <label className="block text-sm font-medium mb-2">Unstake Amount (tokens)</label>
                <input
                  type="number"
                  value={unstakeAmount}
                  onChange={(e) => setUnstakeAmount(e.target.value)}
                  className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded text-white"
                  placeholder="Enter amount to unstake"
                />
                <button
                  onClick={unstakeTokens}
                  disabled={loading || !unstakeAmount}
                  className="mt-2 w-full bg-green-600 hover:bg-green-700 disabled:bg-gray-600 px-4 py-2 rounded"
                >
                  Unstake Tokens
                </button>
              </div>

              <div>
                <label className="block text-sm font-medium mb-2">Emergency Unstake Amount (tokens)</label>
                <input
                  type="number"
                  value={emergencyUnstakeAmount}
                  onChange={(e) => setEmergencyUnstakeAmount(e.target.value)}
                  className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded text-white"
                  placeholder="Enter amount for emergency unstake"
                />
                <button
                  onClick={emergencyUnstake}
                  disabled={loading || !emergencyUnstakeAmount}
                  className="mt-2 w-full bg-red-600 hover:bg-red-700 disabled:bg-gray-600 px-4 py-2 rounded"
                >
                  Emergency Unstake (Penalty Applied)
                </button>
              </div>

            </div>
          </div>

          {/* Admin Actions */}
          <div className="bg-gray-800 p-6 rounded-lg">
            <h3 className="text-lg font-semibold mb-4">Admin Actions</h3>
            
            <div className="space-y-4">
              <div className="flex space-x-2">
                <button
                  onClick={pauseStaking}
                  disabled={loading}
                  className="flex-1 bg-orange-600 hover:bg-orange-700 disabled:bg-gray-600 px-4 py-2 rounded"
                >
                  Pause Staking
                </button>
                <button
                  onClick={resumeStaking}
                  disabled={loading}
                  className="flex-1 bg-green-600 hover:bg-green-700 disabled:bg-gray-600 px-4 py-2 rounded"
                >
                  Resume Staking
                </button>
              </div>

              <div>
                <label className="block text-sm font-medium mb-2">New Reward Rate (tokens/sec)</label>
                <input
                  type="number"
                  value={newRewardRate}
                  onChange={(e) => setNewRewardRate(e.target.value)}
                  className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded text-white"
                  placeholder="Enter new reward rate"
                />
                <button
                  onClick={updateRewardRate}
                  disabled={loading || !newRewardRate}
                  className="mt-2 w-full bg-purple-600 hover:bg-purple-700 disabled:bg-gray-600 px-4 py-2 rounded"
                >
                  Update Reward Rate
                </button>
              </div>

              <div>
                <label className="block text-sm font-medium mb-2">New Staking Period (seconds)</label>
                <input
                  type="number"
                  value={newStakingPeriod}
                  onChange={(e) => setNewStakingPeriod(e.target.value)}
                  className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded text-white"
                  placeholder="Enter new staking period"
                />
                <button
                  onClick={updateStakingPeriod}
                  disabled={loading || !newStakingPeriod}
                  className="mt-2 w-full bg-indigo-600 hover:bg-indigo-700 disabled:bg-gray-600 px-4 py-2 rounded"
                >
                  Update Staking Period
                </button>
              </div>

              <div>
                <label className="block text-sm font-medium mb-2">Fund Contract (tokens)</label>
                <input
                  type="number"
                  value={fundAmount}
                  onChange={(e) => setFundAmount(e.target.value)}
                  className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded text-white"
                  placeholder="Enter amount to fund contract"
                />
                <p className="text-gray-400 text-xs mt-1">
                  Add tokens to the contract for user rewards
                </p>
                <button
                  onClick={fundContract}
                  disabled={loading || !fundAmount}
                  className="mt-2 w-full bg-purple-600 hover:bg-purple-700 disabled:bg-gray-600 px-4 py-2 rounded"
                >
                  💰 Fund Contract
                </button>
              </div>

              <button
                onClick={initializeStaking}
                disabled={loading}
                className="w-full bg-blue-600 hover:bg-blue-700 disabled:bg-gray-600 px-4 py-2 rounded"
              >
                {loading ? 'Initializing...' : (stakingVault ? 'Contract Already Initialized' : 'Initialize Staking Contract')}
              </button>
            </div>
          </div>
        </div>

        {/* Refresh Button */}
        <div className="text-center mt-8">
          <button
            onClick={() => fetchUserData(true)}
            disabled={loading}
            className="bg-gray-600 hover:bg-gray-700 disabled:bg-gray-500 px-6 py-2 rounded"
          >
            {loading ? 'Refreshing...' : 'Refresh Data'}
          </button>
        </div>
      </div>
    </div>
  );
}

export default App;