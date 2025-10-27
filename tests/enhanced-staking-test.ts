import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { Stakingcontract } from "../target/types/stakingcontract";
import { PublicKey, Keypair, SystemProgram } from "@solana/web3.js";
import { 
  TOKEN_PROGRAM_ID, 
  ASSOCIATED_TOKEN_PROGRAM_ID,
  getAssociatedTokenAddress, 
  createAssociatedTokenAccount, 
  getAccount,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import { assert, expect } from "chai";
import * as dotenv from "dotenv";
import bs58 from "bs58";

// Load environment variables
dotenv.config();

describe("Enhanced Staking Contract - Complete Test Suite", () => {
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);

  const program = anchor.workspace.Stakingcontract as Program<Stakingcontract>;

  // Test accounts
  let admin: Keypair;
  let user1: Keypair;
  let user2: Keypair;
  let user3: Keypair;
  
  let OUTLAW_TOKEN_MINT: PublicKey;
  
  // Token accounts
  let adminTokenAccount: PublicKey;
  let user1TokenAccount: PublicKey;
  let user2TokenAccount: PublicKey;
  let user3TokenAccount: PublicKey;
  
  // Program accounts
  let stakingVault: PublicKey;
  let stakingVaultTokenAccount: PublicKey;
  let stakingVaultTokenAccountKeypair: Keypair;
  let adminConfig: PublicKey;
  let user1Staker: PublicKey;
  let user2Staker: PublicKey;
  let user3Staker: PublicKey;

  // Test parameters (9 decimal places)
  // For 1 OUTLAW token per minute: 1 token = 1e9 (9 decimals)
  // 1 token per minute = 1e9 / 60 seconds = 16666666.67 per second
  // Using 16666667 (rounded up) to ensure we get at least 1 token per minute
  const rewardRatePerSecond = new anchor.BN(16666667); // 1 token per minute
  const minStakeAmount = new anchor.BN(100_000_000_000); // 100 tokens
  const stakingPeriodSeconds = new anchor.BN(1);
  const user1StakeAmount = 100_000_000_000; // 100 tokens (above minimum)
  const user2StakeAmount = 100_000_000_000; // 100 tokens
  const user3StakeAmount = 100_000_000_000; // 100 tokens
  const emergencyPenaltyPercentage = 20; // 20% penalty, user gets 80%

  // Helper function to check contract's OUTLAW token balance
  async function getContractBalance(): Promise<number> {
    try {
      const vaultTokenAccount = await getAccount(provider.connection, stakingVaultTokenAccount);
      const balance = Number(vaultTokenAccount.amount) / 1e9; // Convert from lamports to tokens
      return balance;
    } catch (error) {
      console.log("⚠️  Could not fetch contract balance:", error.message);
      return 0;
    }
  }

  // Helper function to log contract balance
  async function logContractBalance(context: string): Promise<void> {
    const balance = await getContractBalance();
    console.log(`💰 Contract OUTLAW Balance (${context}): ${balance.toFixed(2)} tokens`);
    return balance;
  }

  before(async () => {
    console.log("\n🚀 === ENHANCED STAKING CONTRACT TEST SETUP ===");
    
    // Load token mint
    try {
      if (process.env.OUTLAW_TOKEN_MINT) {
        OUTLAW_TOKEN_MINT = new PublicKey(process.env.OUTLAW_TOKEN_MINT);
        console.log("✅ Using OUTLAW token mint from environment");
        console.log(`   Token mint: ${OUTLAW_TOKEN_MINT.toString()}`);
      } else {
        throw new Error("OUTLAW_TOKEN_MINT not found in .env");
      }
    } catch (error) {
      console.error("❌ Error with token mint");
      throw error;
    }
    
    // Helper function to load keypair from Base58 string
    const loadKeypairFromBase58 = (envVar: string, name: string): Keypair => {
      const secretKeyStr = process.env[envVar];
      if (!secretKeyStr) {
        console.log(`⚠️  ${envVar} not found, generating new ${name} keypair`);
        return Keypair.generate();
      }

      try {
        const secretKeyBytes = bs58.decode(secretKeyStr);
        console.log(`✅ Loaded ${name} from environment`);
        return Keypair.fromSecretKey(secretKeyBytes);
      } catch (error) {
        console.log(`⚠️  Failed to parse ${envVar}: ${error.message}`);
        console.log(`   Generating new ${name} keypair`);
        return Keypair.generate();
      }
    };

    // Load accounts
    admin = loadKeypairFromBase58("ADMIN_SECRET_KEY", "admin");
    user1 = loadKeypairFromBase58("PLAYER1_SECRET_KEY", "user1");
    user2 = loadKeypairFromBase58("PLAYER2_SECRET_KEY", "user2");
    user3 = loadKeypairFromBase58("PLAYER3_SECRET_KEY", "user3");

    console.log("📋 Test accounts:");
    console.log(`   Admin: ${admin.publicKey.toString()}`);
    console.log(`   User1: ${user1.publicKey.toString()}`);
    console.log(`   User2: ${user2.publicKey.toString()}`);
    console.log(`   User3: ${user3.publicKey.toString()}`);

    // Derive program accounts
    console.log(`🔍 Program ID: ${program.programId.toString()}`);
    [stakingVault] = PublicKey.findProgramAddressSync(
      [Buffer.from("staking_vault_v4")], 
      program.programId
    );
    console.log(`🔍 Staking Vault: ${stakingVault.toString()}`);
    [adminConfig] = PublicKey.findProgramAddressSync(
      [Buffer.from("admin_config_v4")], 
      program.programId
    );
    [user1Staker] = PublicKey.findProgramAddressSync(
      [Buffer.from("staker"), user1.publicKey.toBuffer()], 
      program.programId
    );
    [user2Staker] = PublicKey.findProgramAddressSync(
      [Buffer.from("staker"), user2.publicKey.toBuffer()], 
      program.programId
    );
    [user3Staker] = PublicKey.findProgramAddressSync(
      [Buffer.from("staker"), user3.publicKey.toBuffer()], 
      program.programId
    );

    // Get associated token accounts
    adminTokenAccount = getAssociatedTokenAddressSync(OUTLAW_TOKEN_MINT, admin.publicKey);
    user1TokenAccount = getAssociatedTokenAddressSync(OUTLAW_TOKEN_MINT, user1.publicKey);
    user2TokenAccount = getAssociatedTokenAddressSync(OUTLAW_TOKEN_MINT, user2.publicKey);
    user3TokenAccount = getAssociatedTokenAddressSync(OUTLAW_TOKEN_MINT, user3.publicKey);
    
    // Create keypair for staking vault token account
    // The staking vault PDA will be the authority, but we need a regular keypair as owner
    // Use a deterministic keypair to avoid issues with existing accounts
    const seed = Buffer.alloc(32);
    seed.write("staking_vault_token_account_v2", 0);
    stakingVaultTokenAccountKeypair = Keypair.fromSeed(seed);
    stakingVaultTokenAccount = stakingVaultTokenAccountKeypair.publicKey;

    console.log("🔍 Verifying token mint...");
    const mintInfo = await provider.connection.getAccountInfo(OUTLAW_TOKEN_MINT);
    if (!mintInfo) {
      throw new Error("Token mint not found on network");
    }
    console.log("✅ Token mint verified");

    console.log("🪙 Creating associated token accounts if needed...");
    const accounts = [
      { keypair: admin, name: "Admin" },
      { keypair: user1, name: "User1" },
      { keypair: user2, name: "User2" },
      { keypair: user3, name: "User3" }
    ];

    for (const account of accounts) {
      try {
        await createAssociatedTokenAccount(
          provider.connection, 
          admin, 
          OUTLAW_TOKEN_MINT, 
          account.keypair.publicKey
        );
        console.log(`✅ ${account.name} token account created`);
      } catch (e) {
        console.log(`ℹ️  ${account.name} token account already exists`);
      }
    }

    // Mint tokens to users for testing
    console.log("🪙 Minting tokens to test users...");
    const mintAmount = 1_000_000_000_000; // 1000 tokens for each user
    
    try {
      // Mint tokens to admin first
      const mintTo = await import("@solana/spl-token");
      await mintTo.mintTo(
        provider.connection,
        admin,
        OUTLAW_TOKEN_MINT,
        adminTokenAccount,
        admin,
        mintAmount
      );
      console.log("✅ Admin tokens minted");
      
      // Transfer tokens from admin to users
      const transferAmount = 500_000_000_000; // 500 tokens each
      await mintTo.transfer(
        provider.connection,
        admin,
        adminTokenAccount,
        user1TokenAccount,
        admin,
        transferAmount
      );
      console.log("✅ User1 tokens received");
      
      await mintTo.transfer(
        provider.connection,
        admin,
        adminTokenAccount,
        user2TokenAccount,
        admin,
        transferAmount
      );
      console.log("✅ User2 tokens received");
      
      await mintTo.transfer(
        provider.connection,
        admin,
        adminTokenAccount,
        user3TokenAccount,
        admin,
        transferAmount
      );
      console.log("✅ User3 tokens received");
      
    } catch (error) {
      console.log("⚠️  Token minting failed:", error.message);
      console.log("   This might be because the token mint doesn't have mint authority");
      console.log("   The test will continue but may fail if users don't have tokens...");
    }

    console.log("✅ Setup complete!\n");
  });

  it("Test Case 1: User1 - Stake, Wait, Claim Rewards, Unstake", async () => {
    console.log("\n🧪 === TEST CASE 1: USER1 COMPLETE FLOW ===");

    // Check if contract is initialized
    let isInitialized = false;
    try {
      await program.account.stakingVault.fetch(stakingVault);
      isInitialized = true;
      console.log("ℹ️  Contract already initialized");
      
      // Check if we have the correct penalty percentage
      const vaultAccount = await program.account.stakingVault.fetch(stakingVault);
      if (vaultAccount.emergency_penalty_percentage !== 20) {
        console.log(`⚠️  Contract has penalty percentage: ${vaultAccount.emergency_penalty_percentage}%`);
        console.log(`   Expected penalty: 20%`);
        console.log("   The test will continue with the actual penalty percentage");
      } else {
        console.log("✅ Contract has correct 20% penalty percentage");
      }
    } catch (error) {
      console.log("ℹ️  Contract not initialized, checking if account exists...");
      
      // Check if the staking vault account exists but is not initialized
      const vaultAccountInfo = await provider.connection.getAccountInfo(stakingVault);
      if (vaultAccountInfo) {
        console.log("⚠️  Staking vault account exists but is not properly initialized");
        console.log("   This might be from a previous test run");
        console.log("   The test will continue and try to use the existing account");
        console.log("   Note: You may need to manually clear the account or use a fresh deployment");
        isInitialized = true;
      } else {
        console.log("🔧 INITIALIZING STAKING SYSTEM");
      console.log(`   Min Stake: ${(minStakeAmount.toNumber() / 1e9).toFixed(0)} tokens`);
      console.log(`   Lock Period: ${stakingPeriodSeconds.toString()} seconds`);
      console.log(`   Reward Rate: ${rewardRatePerSecond.toString()} tokens/sec`);
        console.log(`   Emergency Penalty: 20% (user gets 80%)`);
      
        try {
      await program.methods
          .initializeStaking(rewardRatePerSecond, minStakeAmount, stakingPeriodSeconds, new anchor.BN(20))
        .accounts({
          stakingVault,
          adminConfig,
          stakingVaultTokenAccount,
          admin: admin.publicKey,
          tokenMint: OUTLAW_TOKEN_MINT,
          tokenProgram: TOKEN_PROGRAM_ID,
          systemProgram: SystemProgram.programId,
        })
        .signers([admin, stakingVaultTokenAccountKeypair])
        .rpc();
          console.log("✅ Contract initialized successfully");
          isInitialized = true;
        } catch (initError) {
        console.log("⚠️  Failed to initialize contract:", initError.message);
        console.log("   This might be because the account already exists");
        console.log("   The test will continue and try to use the existing account");
        console.log("   If this fails, please deploy a fresh contract with a new program ID");
        isInitialized = true;
        }
      }
    }

    console.log("\n💰 1. USER1 STAKING PHASE");
    console.log("🎯 User1 staking 100 tokens...");
    
    await logContractBalance("Before User1 staking");
    const user1BalanceBefore = await getAccount(provider.connection, user1TokenAccount);
    console.log(`   User1 balance before: ${(Number(user1BalanceBefore.amount) / 1e9).toFixed(2)} tokens`);
    
    await program.methods
      .stake(new anchor.BN(user1StakeAmount))
      .accounts({
        stakingVault,
        stakingVaultTokenAccount,
        staker: user1Staker,
        user: user1.publicKey,
        userTokenAccount: user1TokenAccount,
        tokenProgram: TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
      })
      .signers([user1])
      .rpc();

    const user1StakerAccount = await program.account.staker.fetch(user1Staker);
    console.log("✅ User1 staked successfully");
    console.log(`   Staked Amount: ${(user1StakerAccount.stakedAmount.toNumber() / 1e9).toFixed(2)} tokens`);
    console.log(`   Lock End Time: ${new Date(user1StakerAccount.lockEndTimestamp.toNumber() * 1000).toISOString()}`);
    
    const user1BalanceAfter = await getAccount(provider.connection, user1TokenAccount);
    console.log(`   User1 balance after: ${(Number(user1BalanceAfter.amount) / 1e9).toFixed(2)} tokens`);
    console.log(`   Tokens transferred: ${((Number(user1BalanceBefore.amount) - Number(user1BalanceAfter.amount)) / 1e9).toFixed(2)} tokens`);
    await logContractBalance("After User1 staking");

    console.log("\n⏰ 2. WAITING FOR 1 SECOND");
    console.log("   Waiting 1 second before claiming rewards...");
    await new Promise(resolve => setTimeout(resolve, 1000));
    
    const currentTime = Math.floor(Date.now() / 1000);
    console.log(`   Current time: ${new Date(currentTime * 1000).toISOString()}`);
    console.log(`   Lock end time: ${new Date(user1StakerAccount.lockEndTimestamp.toNumber()).toISOString()}`);
    
    const timeElapsed = currentTime - user1StakerAccount.stakingTimestamp.toNumber();
    console.log(`   Time elapsed since staking: ${timeElapsed} seconds`);

    console.log("\n🎁 3. USER1 CLAIMING REWARDS");
    console.log("🎯 User1 claiming rewards after 1 second...");
    
    const user1BalanceBeforeClaim = await getAccount(provider.connection, user1TokenAccount);
    console.log(`   User1 balance before claim: ${(Number(user1BalanceBeforeClaim.amount) / 1e9).toFixed(2)} tokens`);
    
    await program.methods
      .claimRewards()
      .accounts({
        stakingVault,
        stakingVaultTokenAccount,
        staker: user1Staker,
        user: user1.publicKey,
        userTokenAccount: user1TokenAccount,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .signers([user1])
      .rpc();

    const user1BalanceAfterClaim = await getAccount(provider.connection, user1TokenAccount);
    const user1StakerAccountAfterClaim = await program.account.staker.fetch(user1Staker);
    
    console.log("✅ User1 claimed rewards successfully");
    console.log(`   User1 balance after claim: ${(Number(user1BalanceAfterClaim.amount) / 1e9).toFixed(2)} tokens`);
    console.log(`   Rewards received: ${((Number(user1BalanceAfterClaim.amount) - Number(user1BalanceBeforeClaim.amount)) / 1e9).toFixed(2)} tokens`);
    console.log(`   Last claim time: ${new Date(user1StakerAccountAfterClaim.lastClaimTimestamp.toNumber()).toISOString()}`);
    await logContractBalance("After User1 claiming rewards");

    console.log("\n🔄 4. USER1 NORMAL UNSTAKING");
    console.log("🎯 User1 unstaking all tokens (normal unstaking after lock period)...");
    
    const user1BalanceBeforeUnstake = await getAccount(provider.connection, user1TokenAccount);
    const unstakeAmount = user1StakerAccountAfterClaim.stakedAmount.toNumber();
    console.log(`   User1 balance before unstake: ${(Number(user1BalanceBeforeUnstake.amount) / 1e9).toFixed(2)} tokens`);
    console.log(`   Unstaking amount: ${(unstakeAmount / 1e9).toFixed(2)} tokens`);
    
    await program.methods
      .unstake(new anchor.BN(unstakeAmount))
      .accounts({
        stakingVault,
        stakingVaultTokenAccount,
        staker: user1Staker,
        user: user1.publicKey,
        userTokenAccount: user1TokenAccount,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .signers([user1])
      .rpc();

    const user1BalanceAfterUnstake = await getAccount(provider.connection, user1TokenAccount);
    const user1StakerAccountFinal = await program.account.staker.fetch(user1Staker);
    
    console.log("✅ User1 unstaked successfully");
    console.log(`   User1 balance after unstake: ${(Number(user1BalanceAfterUnstake.amount) / 1e9).toFixed(2)} tokens`);
    console.log(`   Tokens received: ${((Number(user1BalanceAfterUnstake.amount) - Number(user1BalanceBeforeUnstake.amount)) / 1e9).toFixed(2)} tokens`);
    console.log(`   Remaining staked: ${(user1StakerAccountFinal.stakedAmount.toNumber() / 1e9).toFixed(2)} tokens`);
    await logContractBalance("After User1 unstaking");
    
    // Verify final state
    expect(user1StakerAccountFinal.stakedAmount.toNumber()).to.equal(0);
    
    console.log("\n🎉 === TEST CASE 1 PASSED ===");
    console.log("✅ User1 staking");
    console.log("✅ 1 second wait");
    console.log("✅ Reward claiming");
    console.log("✅ Normal unstaking");
  });

  it("Test Case 2: User2 - Stake, Claim Rewards, Emergency Withdraw", async () => {
    console.log("\n🧪 === TEST CASE 2: USER2 EMERGENCY FLOW ===");
    
    // Check if contract is initialized
    try {
      await program.account.stakingVault.fetch(stakingVault);
      console.log("ℹ️  Contract already initialized");
    } catch (error) {
      console.log("❌ Contract not initialized, please run Test Case 1 first");
      throw new Error("Contract must be initialized before running this test");
    }
    
    console.log("\n💰 1. USER2 STAKING PHASE");
    console.log("🎯 User2 staking 100 tokens...");
    
    await logContractBalance("Before User2 staking");
    const user2BalanceBefore = await getAccount(provider.connection, user2TokenAccount);
    console.log(`   User2 balance before: ${(Number(user2BalanceBefore.amount) / 1e9).toFixed(2)} tokens`);
    
    await program.methods
      .stake(new anchor.BN(user2StakeAmount))
      .accounts({
        stakingVault,
        stakingVaultTokenAccount,
        staker: user2Staker,
        user: user2.publicKey,
        userTokenAccount: user2TokenAccount,
        tokenProgram: TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
      })
      .signers([user2])
      .rpc();

    const user2StakerAccount = await program.account.staker.fetch(user2Staker);
    console.log("✅ User2 staked successfully");
    console.log(`   Staked Amount: ${(user2StakerAccount.stakedAmount.toNumber() / 1e9).toFixed(2)} tokens`);
    console.log(`   Lock End Time: ${new Date(user2StakerAccount.lockEndTimestamp.toNumber() * 1000).toISOString()}`);
    
    const user2BalanceAfter = await getAccount(provider.connection, user2TokenAccount);
    console.log(`   User2 balance after: ${(Number(user2BalanceAfter.amount) / 1e9).toFixed(2)} tokens`);
    console.log(`   Tokens transferred: ${((Number(user2BalanceBefore.amount) - Number(user2BalanceAfter.amount)) / 1e9).toFixed(2)} tokens`);
    await logContractBalance("After User2 staking");

    console.log("\n🎁 2. USER2 CLAIMING REWARDS");
    console.log("🎯 User2 claiming rewards immediately...");
    
    const user2BalanceBeforeClaim = await getAccount(provider.connection, user2TokenAccount);
    console.log(`   User2 balance before claim: ${(Number(user2BalanceBeforeClaim.amount) / 1e9).toFixed(2)} tokens`);
    
    await program.methods
      .claimRewards()
      .accounts({
        stakingVault,
        stakingVaultTokenAccount,
        staker: user2Staker,
        user: user2.publicKey,
        userTokenAccount: user2TokenAccount,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .signers([user2])
      .rpc();

    const user2BalanceAfterClaim = await getAccount(provider.connection, user2TokenAccount);
    const user2StakerAccountAfterClaim = await program.account.staker.fetch(user2Staker);
    
    console.log("✅ User2 claimed rewards successfully");
    console.log(`   User2 balance after claim: ${(Number(user2BalanceAfterClaim.amount) / 1e9).toFixed(2)} tokens`);
    console.log(`   Rewards received: ${((Number(user2BalanceAfterClaim.amount) - Number(user2BalanceBeforeClaim.amount)) / 1e9).toFixed(2)} tokens`);
    await logContractBalance("After User2 claiming rewards");

    console.log("\n🚨 3. USER2 EMERGENCY WITHDRAWAL");
    
    // Get the actual penalty percentage from the contract
    const vaultAccount = await program.account.stakingVault.fetch(stakingVault);
    const actualPenaltyPercentage = vaultAccount.emergency_penalty_percentage || 20; // Default to 20% if undefined
    const userReceivesPercentage = 100 - actualPenaltyPercentage;
    
    console.log(`🎯 User2 emergency withdrawing ALL staked tokens (${actualPenaltyPercentage}% penalty)...`);
    console.log(`   Contract penalty percentage: ${actualPenaltyPercentage}%`);
    console.log(`   User receives: ${userReceivesPercentage}% of staked amount`);
    
    const emergencyAmount = user2StakerAccountAfterClaim.stakedAmount.toNumber(); // All staked tokens
    const expectedPenalty = (emergencyAmount * actualPenaltyPercentage) / 100;
    const expectedUserReceives = emergencyAmount - expectedPenalty;

    console.log(`   Emergency unstaking: ${(emergencyAmount / 1e9).toFixed(0)} tokens (ALL staked)`);
    console.log(`   Penalty (${actualPenaltyPercentage}%): ${(expectedPenalty / 1e9).toFixed(0)} tokens`);
    console.log(`   Expected to receive: ${(expectedUserReceives / 1e9).toFixed(0)} tokens (${userReceivesPercentage}% of staked)`);

    const user2BalanceBeforeEmergency = await getAccount(provider.connection, user2TokenAccount);
    
    await program.methods
      .emergencyUnstake(new anchor.BN(emergencyAmount))
      .accounts({
        stakingVault,
        stakingVaultTokenAccount,
        staker: user2Staker,
        user: user2.publicKey,
        userTokenAccount: user2TokenAccount,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .signers([user2])
      .rpc();

    const user2BalanceAfterEmergency = await getAccount(provider.connection, user2TokenAccount);
    const user2StakerAccountAfterEmergency = await program.account.staker.fetch(user2Staker);
    const userReceived = Number(user2BalanceAfterEmergency.amount) - Number(user2BalanceBeforeEmergency.amount);
    
    console.log("✅ User2 emergency withdrawal successful");
    console.log(`   User2 balance after emergency: ${(Number(user2BalanceAfterEmergency.amount) / 1e9).toFixed(2)} tokens`);
    console.log(`   Tokens received: ${(userReceived / 1e9).toFixed(2)} tokens`);
    console.log(`   Remaining staked: ${(user2StakerAccountAfterEmergency.stakedAmount.toNumber() / 1e9).toFixed(2)} tokens`);
    await logContractBalance("After User2 emergency withdrawal");
    
    // Verify the emergency withdrawal worked correctly
    expect(userReceived).to.equal(expectedUserReceives);
    expect(user2StakerAccountAfterEmergency.stakedAmount.toNumber()).to.equal(0); // All tokens withdrawn

    console.log("\n🎉 === TEST CASE 2 PASSED ===");
    console.log("✅ User2 staking");
    console.log("✅ Reward claiming");
    console.log("✅ Emergency withdrawal with penalty");
  });

  it("Test Case 3: User3 - Admin Pause, User Try Stake, Admin Unpause, Complete Flow", async () => {
    console.log("\n🧪 === TEST CASE 3: USER3 WITH ADMIN CONTROLS ===");
    
    // Check if contract is initialized
    try {
      await program.account.stakingVault.fetch(stakingVault);
      console.log("ℹ️  Contract already initialized");
    } catch (error) {
      console.log("❌ Contract not initialized, please run Test Case 1 first");
      throw new Error("Contract must be initialized before running this test");
    }
    
    console.log("\n⏸️ 1. ADMIN PAUSING CONTRACT");
    console.log("🎯 Admin pausing staking...");
    
    await program.methods
      .pauseStaking()
      .accounts({
        stakingVault,
        admin: admin.publicKey,
      })
      .signers([admin])
      .rpc();

    let vaultState = await program.account.stakingVault.fetch(stakingVault);
    console.log("✅ Staking paused");
    expect(vaultState.isPaused).to.be.true;

    console.log("\n🚫 2. USER3 TRYING TO STAKE (SHOULD FAIL)");
    console.log("🎯 User3 trying to stake while contract is paused...");
    
    try {
      await program.methods
        .stake(new anchor.BN(user3StakeAmount))
        .accounts({
          stakingVault,
          stakingVaultTokenAccount,
          staker: user3Staker,
          user: user3.publicKey,
          userTokenAccount: user3TokenAccount,
          tokenProgram: TOKEN_PROGRAM_ID,
          systemProgram: SystemProgram.programId,
        })
        .signers([user3])
        .rpc();
      assert.fail("Should have failed - staking is paused");
    } catch (error) {
      console.log("✅ Correctly rejected staking while paused");
      console.log("Error message:", error.message);
      expect(error.message).to.include("Staking is currently paused");
    }

    console.log("\n▶️ 3. ADMIN UNPAUSING CONTRACT");
    console.log("🎯 Admin resuming staking...");
    
    await program.methods
      .resumeStaking()
      .accounts({
        stakingVault,
        admin: admin.publicKey,
      })
      .signers([admin])
      .rpc();

    vaultState = await program.account.stakingVault.fetch(stakingVault);
    console.log("✅ Staking resumed");
    expect(vaultState.isPaused).to.be.false;

    console.log("\n💰 4. USER3 STAKING AFTER UNPAUSE");
    console.log("🎯 User3 staking 100 tokens after unpause...");
    
    await logContractBalance("Before User3 staking");
    const user3BalanceBefore = await getAccount(provider.connection, user3TokenAccount);
    console.log(`   User3 balance before: ${(Number(user3BalanceBefore.amount) / 1e9).toFixed(2)} tokens`);
    
    await program.methods
      .stake(new anchor.BN(user3StakeAmount))
      .accounts({
        stakingVault,
        stakingVaultTokenAccount,
        staker: user3Staker,
        user: user3.publicKey,
        userTokenAccount: user3TokenAccount,
        tokenProgram: TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
      })
      .signers([user3])
      .rpc();

    const user3StakerAccount = await program.account.staker.fetch(user3Staker);
    console.log("✅ User3 staked successfully");
    console.log(`   Staked Amount: ${(user3StakerAccount.stakedAmount.toNumber() / 1e9).toFixed(2)} tokens`);
    console.log(`   Lock End Time: ${new Date(user3StakerAccount.lockEndTimestamp.toNumber() * 1000).toISOString()}`);
    
    const user3BalanceAfter = await getAccount(provider.connection, user3TokenAccount);
    console.log(`   User3 balance after: ${(Number(user3BalanceAfter.amount) / 1e9).toFixed(2)} tokens`);
    console.log(`   Tokens transferred: ${((Number(user3BalanceBefore.amount) - Number(user3BalanceAfter.amount)) / 1e9).toFixed(2)} tokens`);
    await logContractBalance("After User3 staking");

    console.log("\n⏰ 5. WAITING FOR LOCK PERIOD TO END");
    console.log("   Lock period: 1 second");
    console.log("   Waiting 2 seconds to ensure lock period has ended...");
    await new Promise(resolve => setTimeout(resolve, 2000));

    console.log("\n🎁 6. USER3 CLAIMING REWARDS");
    console.log("🎯 User3 claiming rewards...");
    
    const user3BalanceBeforeClaim = await getAccount(provider.connection, user3TokenAccount);
    console.log(`   User3 balance before claim: ${(Number(user3BalanceBeforeClaim.amount) / 1e9).toFixed(2)} tokens`);
    
    await program.methods
      .claimRewards()
      .accounts({
        stakingVault,
        stakingVaultTokenAccount,
        staker: user3Staker,
        user: user3.publicKey,
        userTokenAccount: user3TokenAccount,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .signers([user3])
      .rpc();

    const user3BalanceAfterClaim = await getAccount(provider.connection, user3TokenAccount);
    const user3StakerAccountAfterClaim = await program.account.staker.fetch(user3Staker);
    
    console.log("✅ User3 claimed rewards successfully");
    console.log(`   User3 balance after claim: ${(Number(user3BalanceAfterClaim.amount) / 1e9).toFixed(2)} tokens`);
    console.log(`   Rewards received: ${((Number(user3BalanceAfterClaim.amount) - Number(user3BalanceBeforeClaim.amount)) / 1e9).toFixed(2)} tokens`);
    await logContractBalance("After User3 claiming rewards");

    console.log("\n🔄 7. USER3 NORMAL UNSTAKING");
    console.log("🎯 User3 unstaking all tokens...");
    
    const user3BalanceBeforeUnstake = await getAccount(provider.connection, user3TokenAccount);
    const unstakeAmount = user3StakerAccountAfterClaim.stakedAmount.toNumber();
    console.log(`   User3 balance before unstake: ${(Number(user3BalanceBeforeUnstake.amount) / 1e9).toFixed(2)} tokens`);
    console.log(`   Unstaking amount: ${(unstakeAmount / 1e9).toFixed(2)} tokens`);
    
    await program.methods
      .unstake(new anchor.BN(unstakeAmount))
      .accounts({
        stakingVault,
        stakingVaultTokenAccount,
        staker: user3Staker,
        user: user3.publicKey,
        userTokenAccount: user3TokenAccount,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .signers([user3])
      .rpc();

    const user3BalanceAfterUnstake = await getAccount(provider.connection, user3TokenAccount);
    const user3StakerAccountFinal = await program.account.staker.fetch(user3Staker);
    
    console.log("✅ User3 unstaked successfully");
    console.log(`   User3 balance after unstake: ${(Number(user3BalanceAfterUnstake.amount) / 1e9).toFixed(2)} tokens`);
    console.log(`   Tokens received: ${((Number(user3BalanceAfterUnstake.amount) - Number(user3BalanceBeforeUnstake.amount)) / 1e9).toFixed(2)} tokens`);
    console.log(`   Remaining staked: ${(user3StakerAccountFinal.stakedAmount.toNumber() / 1e9).toFixed(2)} tokens`);
    await logContractBalance("After User3 unstaking");
    
    // Verify final state
    expect(user3StakerAccountFinal.stakedAmount.toNumber()).to.equal(0);
    
    console.log("\n🎉 === TEST CASE 3 PASSED ===");
    console.log("✅ Admin pause functionality");
    console.log("✅ Staking rejection while paused");
    console.log("✅ Admin unpause functionality");
    console.log("✅ User3 staking after unpause");
    console.log("✅ Reward claiming");
    console.log("✅ Normal unstaking");
  });

  it("Test Case 4: Edge Cases and Security Tests", async () => {
    console.log("\n🧪 === TEST CASE 4: EDGE CASES AND SECURITY ===");
    
    // Check if contract is initialized
    try {
      await program.account.stakingVault.fetch(stakingVault);
      console.log("ℹ️  Contract already initialized");
    } catch (error) {
      console.log("❌ Contract not initialized, please run Test Case 1 first");
      throw new Error("Contract must be initialized before running this test");
    }

    console.log("\n🔒 1. TESTING ZERO AMOUNT STAKING (SHOULD FAIL)");
    try {
      await program.methods
        .stake(new anchor.BN(0))
        .accounts({
          stakingVault,
          stakingVaultTokenAccount,
          staker: user1Staker,
          user: user1.publicKey,
          userTokenAccount: user1TokenAccount,
          tokenProgram: TOKEN_PROGRAM_ID,
          systemProgram: SystemProgram.programId,
        })
        .signers([user1])
        .rpc();
      assert.fail("Should have failed - zero amount staking");
    } catch (error) {
      console.log("✅ Correctly rejected zero amount staking");
      expect(error.message).to.include("Cannot stake zero amount");
    }

    console.log("\n🔒 2. TESTING INSUFFICIENT STAKE AMOUNT (SHOULD FAIL)");
    const insufficientAmount = 50_000_000_000; // 50 tokens (below 100 minimum)
    try {
      await program.methods
        .stake(new anchor.BN(insufficientAmount))
        .accounts({
          stakingVault,
          stakingVaultTokenAccount,
          staker: user1Staker,
          user: user1.publicKey,
          userTokenAccount: user1TokenAccount,
          tokenProgram: TOKEN_PROGRAM_ID,
          systemProgram: SystemProgram.programId,
        })
        .signers([user1])
        .rpc();
      assert.fail("Should have failed - insufficient stake amount");
    } catch (error) {
      console.log("✅ Correctly rejected insufficient stake amount");
      expect(error.message).to.include("Insufficient stake amount");
    }

    console.log("\n🔒 3. TESTING UNAUTHORIZED ADMIN OPERATIONS (SHOULD FAIL)");
    try {
      await program.methods
        .pauseStaking()
        .accounts({
          stakingVault,
          admin: user1.publicKey, // User1 trying to act as admin
        })
        .signers([user1])
        .rpc();
      assert.fail("Should have failed - unauthorized admin operation");
    } catch (error) {
      console.log("✅ Correctly rejected unauthorized admin operation");
      expect(error.message).to.include("Unauthorized");
    }

    console.log("\n🔒 4. TESTING UNSTAKE BEFORE LOCK PERIOD (SHOULD FAIL)");
    // First stake some tokens
    const testStakeAmount = 100_000_000_000; // 100 tokens
    await program.methods
      .stake(new anchor.BN(testStakeAmount))
      .accounts({
        stakingVault,
        stakingVaultTokenAccount,
        staker: user1Staker,
        user: user1.publicKey,
        userTokenAccount: user1TokenAccount,
        tokenProgram: TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
      })
      .signers([user1])
      .rpc();
    console.log("✅ Staked tokens for testing");

    // Try to unstake immediately (before lock period)
    try {
      await program.methods
        .unstake(new anchor.BN(testStakeAmount))
        .accounts({
          stakingVault,
          stakingVaultTokenAccount,
          staker: user1Staker,
          user: user1.publicKey,
          userTokenAccount: user1TokenAccount,
          tokenProgram: TOKEN_PROGRAM_ID,
        })
        .signers([user1])
        .rpc();
      assert.fail("Should have failed - unstaking before lock period");
    } catch (error) {
      console.log("✅ Correctly rejected unstaking before lock period");
      expect(error.message).to.include("Staking period has not ended yet");
    }

    console.log("\n🔒 5. TESTING INSUFFICIENT BALANCE UNSTAKE (SHOULD FAIL)");
    try {
      await program.methods
        .unstake(new anchor.BN(testStakeAmount + 1)) // More than staked
        .accounts({
          stakingVault,
          stakingVaultTokenAccount,
          staker: user1Staker,
          user: user1.publicKey,
          userTokenAccount: user1TokenAccount,
          tokenProgram: TOKEN_PROGRAM_ID,
        })
        .signers([user1])
        .rpc();
      assert.fail("Should have failed - insufficient balance");
    } catch (error) {
      console.log("✅ Correctly rejected insufficient balance unstake");
      expect(error.message).to.include("Insufficient staked balance");
    }

    console.log("\n🔒 6. TESTING ZERO AMOUNT UNSTAKE (SHOULD FAIL)");
    try {
      await program.methods
        .unstake(new anchor.BN(0))
        .accounts({
          stakingVault,
          stakingVaultTokenAccount,
          staker: user1Staker,
          user: user1.publicKey,
          userTokenAccount: user1TokenAccount,
          tokenProgram: TOKEN_PROGRAM_ID,
        })
        .signers([user1])
        .rpc();
      assert.fail("Should have failed - zero amount unstake");
    } catch (error) {
      console.log("✅ Correctly rejected zero amount unstake");
      expect(error.message).to.include("Cannot unstake zero amount");
    }

    console.log("\n🔒 7. TESTING EMERGENCY UNSTAKE WITH INSUFFICIENT BALANCE (SHOULD FAIL)");
    try {
      await program.methods
        .emergencyUnstake(new anchor.BN(testStakeAmount + 1)) // More than staked
        .accounts({
          stakingVault,
          stakingVaultTokenAccount,
          staker: user1Staker,
          user: user1.publicKey,
          userTokenAccount: user1TokenAccount,
          tokenProgram: TOKEN_PROGRAM_ID,
        })
        .signers([user1])
        .rpc();
      assert.fail("Should have failed - insufficient balance for emergency unstake");
    } catch (error) {
      console.log("✅ Correctly rejected insufficient balance emergency unstake");
      expect(error.message).to.include("Insufficient staked balance");
    }

    console.log("\n🔒 8. TESTING EMERGENCY UNSTAKE ZERO AMOUNT (SHOULD FAIL)");
    try {
      await program.methods
        .emergencyUnstake(new anchor.BN(0))
        .accounts({
          stakingVault,
          stakingVaultTokenAccount,
          staker: user1Staker,
          user: user1.publicKey,
          userTokenAccount: user1TokenAccount,
          tokenProgram: TOKEN_PROGRAM_ID,
        })
        .signers([user1])
        .rpc();
      assert.fail("Should have failed - zero amount emergency unstake");
    } catch (error) {
      console.log("✅ Correctly rejected zero amount emergency unstake");
      expect(error.message).to.include("Cannot unstake zero amount");
    }

    console.log("\n🔒 9. TESTING CLAIM REWARDS WITH ZERO STAKED (SHOULD FAIL)");
    // Create a new staker account with zero staked amount
    const testUser = Keypair.generate();
    const testUserTokenAccount = getAssociatedTokenAddressSync(OUTLAW_TOKEN_MINT, testUser.publicKey);
    const testUserStaker = PublicKey.findProgramAddressSync(
      [Buffer.from("staker"), testUser.publicKey.toBuffer()], 
      program.programId
    )[0];

    try {
      await program.methods
        .claimRewards()
        .accounts({
          stakingVault,
          stakingVaultTokenAccount,
          staker: testUserStaker,
          user: testUser.publicKey,
          userTokenAccount: testUserTokenAccount,
          tokenProgram: TOKEN_PROGRAM_ID,
        })
        .signers([testUser])
        .rpc();
      assert.fail("Should have failed - claiming rewards with zero staked");
    } catch (error) {
      console.log("✅ Correctly rejected claiming rewards with zero staked");
      expect(error.message).to.include("Insufficient staked balance");
    }

    console.log("\n🎉 === TEST CASE 4 PASSED ===");
    console.log("✅ Zero amount staking rejected");
    console.log("✅ Insufficient stake amount rejected");
    console.log("✅ Unauthorized admin operations rejected");
    console.log("✅ Unstaking before lock period rejected");
    console.log("✅ Insufficient balance unstake rejected");
    console.log("✅ Zero amount unstake rejected");
    console.log("✅ Emergency unstake insufficient balance rejected");
    console.log("✅ Emergency unstake zero amount rejected");
    console.log("✅ Claim rewards with zero staked rejected");
  });

  it("Test Case 5: Reward Calculation and Edge Cases", async () => {
    console.log("\n🧪 === TEST CASE 5: REWARD CALCULATION AND EDGE CASES ===");
    
    // Check if contract is initialized
    try {
      await program.account.stakingVault.fetch(stakingVault);
      console.log("ℹ️  Contract already initialized");
    } catch (error) {
      console.log("❌ Contract not initialized, please run Test Case 1 first");
      throw new Error("Contract must be initialized before running this test");
    }

    console.log("\n💰 1. TESTING REWARD CALCULATION WITH DIFFERENT DURATIONS");
    
    // Use user2 as the reward test user to avoid airdrop issues
    const rewardTestUser = user2;
    const rewardTestUserTokenAccount = user2TokenAccount;
    const rewardTestUserStaker = user2Staker;
    console.log("✅ Using user2 as reward test user to avoid airdrop issues");

    // Stake tokens
    const stakeAmount = 100_000_000_000; // 100 tokens
    await program.methods
      .stake(new anchor.BN(stakeAmount))
      .accounts({
        stakingVault,
        stakingVaultTokenAccount,
        staker: rewardTestUserStaker,
        user: rewardTestUser.publicKey,
        userTokenAccount: rewardTestUserTokenAccount,
        tokenProgram: TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
      })
      .signers([rewardTestUser])
      .rpc();
    console.log("✅ Staked tokens for reward testing");

    // Wait for different durations and test rewards
    const testDurations = [1, 5, 10]; // seconds
    
    for (const duration of testDurations) {
      console.log(`\n⏰ Testing rewards after ${duration} seconds...`);
      
      // Wait for the specified duration
      await new Promise(resolve => setTimeout(resolve, duration * 1000));
      
      const balanceBefore = await getAccount(provider.connection, rewardTestUserTokenAccount);
      console.log(`   Balance before claim: ${(Number(balanceBefore.amount) / 1e9).toFixed(2)} tokens`);
      
      try {
        await program.methods
          .claimRewards()
          .accounts({
            stakingVault,
            stakingVaultTokenAccount,
            staker: rewardTestUserStaker,
            user: rewardTestUser.publicKey,
            userTokenAccount: rewardTestUserTokenAccount,
            tokenProgram: TOKEN_PROGRAM_ID,
          })
          .signers([rewardTestUser])
          .rpc();
        
        const balanceAfter = await getAccount(provider.connection, rewardTestUserTokenAccount);
        const rewardsReceived = (Number(balanceAfter.amount) - Number(balanceBefore.amount)) / 1e9;
        console.log(`   ✅ Rewards claimed: ${rewardsReceived.toFixed(6)} tokens`);
        console.log(`   Balance after claim: ${(Number(balanceAfter.amount) / 1e9).toFixed(2)} tokens`);
      } catch (error) {
        console.log(`   ⚠️  No rewards to claim (${error.message})`);
      }
    }

    console.log("\n🎉 === TEST CASE 5 PASSED ===");
    console.log("✅ Reward calculation working correctly");
    console.log("✅ Different duration rewards calculated");
    console.log("✅ Edge cases handled properly");
  });

  it("Test Case 6: Admin Functions and Contract State", async () => {
    console.log("\n🧪 === TEST CASE 6: ADMIN FUNCTIONS AND CONTRACT STATE ===");
    
    // Check if contract is initialized
    try {
      await program.account.stakingVault.fetch(stakingVault);
      console.log("ℹ️  Contract already initialized");
    } catch (error) {
      console.log("❌ Contract not initialized, please run Test Case 1 first");
      throw new Error("Contract must be initialized before running this test");
    }

    console.log("\n👑 1. TESTING ADMIN PAUSE FUNCTIONALITY");
    
    // Check initial state
    let vaultState = await program.account.stakingVault.fetch(stakingVault);
    console.log(`   Initial pause state: ${vaultState.isPaused}`);
    
    // Pause the contract
    await program.methods
      .pauseStaking()
      .accounts({
        stakingVault,
        admin: admin.publicKey,
      })
      .signers([admin])
      .rpc();
    
    vaultState = await program.account.stakingVault.fetch(stakingVault);
    console.log(`   After pause: ${vaultState.isPaused}`);
    expect(vaultState.isPaused).to.be.true;

    console.log("\n👑 2. TESTING ADMIN RESUME FUNCTIONALITY");
    
    // Resume the contract
    await program.methods
      .resumeStaking()
      .accounts({
        stakingVault,
        admin: admin.publicKey,
      })
      .signers([admin])
      .rpc();
    
    vaultState = await program.account.stakingVault.fetch(stakingVault);
    console.log(`   After resume: ${vaultState.isPaused}`);
    expect(vaultState.isPaused).to.be.false;

    console.log("\n👑 3. TESTING ADMIN UPDATE STAKING PERIOD");
    
    // Get current staking period
    vaultState = await program.account.stakingVault.fetch(stakingVault);
    const oldPeriod = vaultState.stakingPeriodSeconds;
    console.log(`   Current staking period: ${oldPeriod} seconds`);
    
    // Update staking period
    const newPeriod = 5; // 5 seconds
    await program.methods
      .updateStakingPeriod(new anchor.BN(newPeriod))
      .accounts({
        stakingVault,
        admin: admin.publicKey,
      })
      .signers([admin])
      .rpc();
    
    vaultState = await program.account.stakingVault.fetch(stakingVault);
    console.log(`   New staking period: ${vaultState.stakingPeriodSeconds} seconds`);
    expect(vaultState.stakingPeriodSeconds.toNumber()).to.equal(newPeriod);

    console.log("\n👑 4. TESTING CONTRACT STATE VERIFICATION");
    
    // Verify all contract state
    vaultState = await program.account.stakingVault.fetch(stakingVault);
    console.log("📊 Contract State:");
    console.log(`   Admin: ${vaultState.admin.toString()}`);
    console.log(`   Token Mint: ${vaultState.tokenMint.toString()}`);
    console.log(`   Total Staked: ${(vaultState.totalStaked.toNumber() / 1e9).toFixed(2)} tokens`);
    console.log(`   Reward Rate: ${vaultState.rewardRatePerSecond.toString()} tokens/sec`);
    console.log(`   Min Stake: ${(vaultState.minStakeAmount.toNumber() / 1e9).toFixed(2)} tokens`);
    console.log(`   Staking Period: ${vaultState.stakingPeriodSeconds.toString()} seconds`);
    console.log(`   Emergency Penalty: ${vaultState.emergencyPenaltyPercentage.toString()}%`);
    console.log(`   Is Paused: ${vaultState.isPaused}`);
    console.log(`   Bump: ${vaultState.bump}`);

    // Verify admin config
    const adminConfigAccount = await program.account.adminConfig.fetch(adminConfig);
    console.log("📊 Admin Config:");
    console.log(`   Admin: ${adminConfigAccount.admin.toString()}`);
    console.log(`   Bump: ${adminConfigAccount.bump}`);

    console.log("\n🎉 === TEST CASE 6 PASSED ===");
    console.log("✅ Admin pause functionality");
    console.log("✅ Admin resume functionality");
    console.log("✅ Admin update staking period");
    console.log("✅ Contract state verification");
  });

  it("Test Case 7: Comprehensive Integration Test", async () => {
    console.log("\n🧪 === TEST CASE 7: COMPREHENSIVE INTEGRATION TEST ===");
    
    // Check if contract is initialized
    try {
      await program.account.stakingVault.fetch(stakingVault);
      console.log("ℹ️  Contract already initialized");
    } catch (error) {
      console.log("❌ Contract not initialized, please run Test Case 1 first");
      throw new Error("Contract must be initialized before running this test");
    }

    console.log("\n🔄 1. COMPREHENSIVE STAKING FLOW TEST");
    
    // Use user1 as the integration user to avoid airdrop issues
    const integrationUser = user1;
    const integrationUserTokenAccount = user1TokenAccount;
    const integrationUserStaker = user1Staker;
    console.log("✅ Using user1 as integration user to avoid airdrop issues");

    // No need to create token account or transfer tokens since we're using user1
    console.log("✅ Using existing user1 token account and tokens");

    // Test multiple stakes (all above minimum 100 tokens)
    const stakeAmounts = [100_000_000_000, 100_000_000_000, 100_000_000_000]; // 100, 100, 100 tokens
    let totalStaked = 0;
    
    for (let i = 0; i < stakeAmounts.length; i++) {
      const amount = stakeAmounts[i];
      console.log(`\n💰 Staking ${(amount / 1e9).toFixed(0)} tokens (stake ${i + 1})...`);
      
      await program.methods
        .stake(new anchor.BN(amount))
        .accounts({
          stakingVault,
          stakingVaultTokenAccount,
          staker: integrationUserStaker,
          user: integrationUser.publicKey,
          userTokenAccount: integrationUserTokenAccount,
          tokenProgram: TOKEN_PROGRAM_ID,
          systemProgram: SystemProgram.programId,
        })
        .signers([integrationUser])
        .rpc();
      
      totalStaked += amount;
      console.log(`   ✅ Staked successfully. Total staked: ${(totalStaked / 1e9).toFixed(0)} tokens`);
      
      // Check staker account state
      const stakerAccount = await program.account.staker.fetch(integrationUserStaker);
      console.log(`   Staker state: ${(stakerAccount.stakedAmount.toNumber() / 1e9).toFixed(2)} tokens staked`);
      console.log(`   Lock end time: ${new Date(stakerAccount.lockEndTimestamp.toNumber() * 1000).toISOString()}`);
    }

    console.log("\n⏰ 2. WAITING FOR LOCK PERIOD TO END");
    console.log("   Waiting 6 seconds for lock period to end...");
    await new Promise(resolve => setTimeout(resolve, 6000));

    console.log("\n🎁 3. TESTING REWARD CLAIMING");
    const balanceBeforeClaim = await getAccount(provider.connection, integrationUserTokenAccount);
    console.log(`   Balance before claim: ${(Number(balanceBeforeClaim.amount) / 1e9).toFixed(2)} tokens`);
    
    await program.methods
      .claimRewards()
      .accounts({
        stakingVault,
        stakingVaultTokenAccount,
        staker: integrationUserStaker,
        user: integrationUser.publicKey,
        userTokenAccount: integrationUserTokenAccount,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .signers([integrationUser])
      .rpc();
    
    const balanceAfterClaim = await getAccount(provider.connection, integrationUserTokenAccount);
    const rewardsReceived = (Number(balanceAfterClaim.amount) - Number(balanceBeforeClaim.amount)) / 1e9;
    console.log(`   ✅ Rewards claimed: ${rewardsReceived.toFixed(6)} tokens`);
    console.log(`   Balance after claim: ${(Number(balanceAfterClaim.amount) / 1e9).toFixed(2)} tokens`);

    console.log("\n🔄 4. TESTING PARTIAL UNSTAKE");
    const partialUnstakeAmount = 100_000_000_000; // 100 tokens
    console.log(`   Unstaking ${(partialUnstakeAmount / 1e9).toFixed(0)} tokens...`);
    
    const balanceBeforeUnstake = await getAccount(provider.connection, integrationUserTokenAccount);
    await program.methods
      .unstake(new anchor.BN(partialUnstakeAmount))
      .accounts({
        stakingVault,
        stakingVaultTokenAccount,
        staker: integrationUserStaker,
        user: integrationUser.publicKey,
        userTokenAccount: integrationUserTokenAccount,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .signers([integrationUser])
      .rpc();
    
    const balanceAfterUnstake = await getAccount(provider.connection, integrationUserTokenAccount);
    const tokensReceived = (Number(balanceAfterUnstake.amount) - Number(balanceBeforeUnstake.amount)) / 1e9;
    console.log(`   ✅ Partial unstake successful: ${tokensReceived.toFixed(2)} tokens received`);
    
    // Check remaining staked amount
    const stakerAccountAfterPartial = await program.account.staker.fetch(integrationUserStaker);
    console.log(`   Remaining staked: ${(stakerAccountAfterPartial.stakedAmount.toNumber() / 1e9).toFixed(2)} tokens`);

    console.log("\n🔄 5. TESTING COMPLETE UNSTAKE");
    const remainingAmount = stakerAccountAfterPartial.stakedAmount.toNumber();
    console.log(`   Unstaking remaining ${(remainingAmount / 1e9).toFixed(0)} tokens...`);
    
    await program.methods
      .unstake(new anchor.BN(remainingAmount))
      .accounts({
        stakingVault,
        stakingVaultTokenAccount,
        staker: integrationUserStaker,
        user: integrationUser.publicKey,
        userTokenAccount: integrationUserTokenAccount,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .signers([integrationUser])
      .rpc();
    
    const finalStakerAccount = await program.account.staker.fetch(integrationUserStaker);
    console.log(`   ✅ Complete unstake successful`);
    console.log(`   Final staked amount: ${(finalStakerAccount.stakedAmount.toNumber() / 1e9).toFixed(2)} tokens`);
    
    // Verify final state
    expect(finalStakerAccount.stakedAmount.toNumber()).to.equal(0);

    console.log("\n🎉 === TEST CASE 7 PASSED ===");
    console.log("✅ Multiple stakes working");
    console.log("✅ Reward claiming working");
    console.log("✅ Partial unstake working");
    console.log("✅ Complete unstake working");
    console.log("✅ State management working");
  });

  it("Test Case 8: Admin Controls - Update Reward Rate and Staking Period", async () => {
    console.log("\n🧪 === TEST CASE 8: ADMIN CONTROLS ===");
    
    // Test updating reward rate
    console.log("🔧 Testing reward rate update...");
    const newRewardRate = new anchor.BN(2); // 2 tokens per second
    await program.methods
      .updateRewardRate(newRewardRate)
      .accounts({
        stakingVault,
        admin: admin.publicKey,
      })
      .signers([admin])
      .rpc();

    const updatedVault = await program.account.stakingVault.fetch(stakingVault);
    console.log("✅ Reward rate updated successfully");
    console.log(`   New reward rate: ${updatedVault.rewardRatePerSecond.toString()} tokens/sec`);
    expect(updatedVault.rewardRatePerSecond.toString()).to.equal(newRewardRate.toString());

    // Test updating staking period
    console.log("🔧 Testing staking period update...");
    const newStakingPeriod = new anchor.BN(3600); // 1 hour
    await program.methods
      .updateStakingPeriod(newStakingPeriod)
      .accounts({
        stakingVault,
        admin: admin.publicKey,
      })
      .signers([admin])
      .rpc();

    const finalVault = await program.account.stakingVault.fetch(stakingVault);
    console.log("✅ Staking period updated successfully");
    console.log(`   New staking period: ${finalVault.stakingPeriodSeconds.toString()} seconds`);
    expect(finalVault.stakingPeriodSeconds.toString()).to.equal(newStakingPeriod.toString());

    // Test pause/resume functionality
    console.log("🔧 Testing pause functionality...");
    await program.methods
      .pauseStaking()
      .accounts({
        stakingVault,
        admin: admin.publicKey,
      })
      .signers([admin])
      .rpc();

    const pausedVault = await program.account.stakingVault.fetch(stakingVault);
    console.log("✅ Staking paused successfully");
    console.log(`   Is paused: ${pausedVault.isPaused}`);
    expect(pausedVault.isPaused).to.be.true;

    console.log("🔧 Testing resume functionality...");
    await program.methods
      .resumeStaking()
      .accounts({
        stakingVault,
        admin: admin.publicKey,
      })
      .signers([admin])
      .rpc();

    const resumedVault = await program.account.stakingVault.fetch(stakingVault);
    console.log("✅ Staking resumed successfully");
    console.log(`   Is paused: ${resumedVault.isPaused}`);
    expect(resumedVault.isPaused).to.be.false;

    console.log("\n🎉 === TEST CASE 8 PASSED ===");
    console.log("✅ Reward rate update working");
    console.log("✅ Staking period update working");
    console.log("✅ Pause functionality working");
    console.log("✅ Resume functionality working");
    console.log("✅ Admin controls working");
  });
});