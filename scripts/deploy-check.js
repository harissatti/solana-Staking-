// Script to check if the contract is properly deployed and accessible
import { Connection, PublicKey } from '@solana/web3.js';
import { Program, AnchorProvider } from '@coral-xyz/anchor';
import stakingContract from '../src/stakingcontract.json';

const PROGRAM_ID = new PublicKey("EaSkaggZHuF24DTCY4CBuEV5e7pY65yA3inH3QjRxvjE");
const TOKEN_MINT = new PublicKey("HbSDMuBHvAQHKihtXRguKT6EpuSqqDvKz1n145wvb7ik");

async function checkContractDeployment() {
  try {
    console.log('🔍 Checking contract deployment...');
    
    // Connect to devnet
    const connection = new Connection('https://api.devnet.solana.com', 'confirmed');
    
    // Check if program exists
    const programInfo = await connection.getAccountInfo(PROGRAM_ID);
    
    if (programInfo) {
      console.log('✅ Contract is deployed and accessible');
      console.log(`📋 Program ID: ${PROGRAM_ID.toString()}`);
      console.log(`💰 Owner: ${programInfo.owner.toString()}`);
      console.log(`📊 Data Length: ${programInfo.data.length} bytes`);
    } else {
      console.log('❌ Contract not found or not accessible');
      return false;
    }
    
    // Check token mint
    const tokenMintInfo = await connection.getAccountInfo(TOKEN_MINT);
    if (tokenMintInfo) {
      console.log('✅ Token mint is accessible');
      console.log(`🪙 Token Mint: ${TOKEN_MINT.toString()}`);
    } else {
      console.log('❌ Token mint not found');
    }
    
    return true;
  } catch (error) {
    console.error('❌ Error checking contract:', error.message);
    return false;
  }
}

// Run the check
checkContractDeployment().then(success => {
  if (success) {
    console.log('\n🎉 Contract deployment check completed successfully!');
    console.log('🚀 You can now use the frontend application.');
  } else {
    console.log('\n💥 Contract deployment check failed!');
    console.log('🔧 Please ensure the contract is properly deployed.');
  }
});
