# Outlaw Staking Frontend

A comprehensive React frontend for the Outlaw Staking smart contract on Solana. This application provides a complete dashboard for managing staking operations, viewing user data, and administering the staking contract.

## Features

### User Features
- **Wallet Connection**: Connect with Phantom, Solflare, and other Solana wallets
- **Token Balance Display**: View your wallet balance for the staking token
- **Stake Tokens**: Stake your tokens to earn rewards
- **Unstake Tokens**: Unstake your tokens after the lock period
- **Emergency Unstake**: Unstake with penalty before lock period ends
- **Claim Rewards**: Claim accumulated staking rewards
- **Real-time Dashboard**: View your staking status, rewards, and vault information

### Admin Features
- **Initialize Contract**: Set up the staking contract with initial parameters
- **Pause/Resume Staking**: Control staking operations
- **Update Reward Rate**: Modify the reward rate per second
- **Update Staking Period**: Change the minimum staking period
- **Vault Management**: Monitor total staked amounts and contract status

## Contract Information

- **Program ID**: `EaSkaggZHuF24DTCY4CBuEV5e7pY65yA3inH3QjRxvjE`
- **Token Mint**: `HbSDMuBHvAQHKihtXRguKT6EpuSqqDvKz1n145wvb7ik`
- **Network**: Solana Devnet

## Getting Started

### Prerequisites

- Node.js (v16 or higher)
- npm or yarn
- A Solana wallet (Phantom, Solflare, etc.)
- Some test tokens on Solana Devnet

### Installation

1. Navigate to the frontend directory:
```bash
cd app/staking-frontend
```

2. Install dependencies:
```bash
npm install
```

3. Start the development server:
```bash
npm start
```

4. Open your browser and navigate to `http://localhost:3000`

### Usage

1. **Connect Wallet**: Click the "Select Wallet" button to connect your Solana wallet
2. **Initialize Contract** (Admin only): If you're the admin, click "Initialize Staking Contract" to set up the contract
3. **Stake Tokens**: Enter an amount and click "Stake Tokens" to start earning rewards
4. **View Dashboard**: Monitor your staked amount, available rewards, and contract status
5. **Claim Rewards**: Click "Claim Rewards" to withdraw your earned rewards
6. **Unstake**: After the lock period, you can unstake your tokens

## Contract Functions

### User Functions

#### `stake(amount: u64)`
Stakes the specified amount of tokens. The tokens will be locked for the staking period.

#### `unstake(amount: u64)`
Unstakes the specified amount of tokens. Only works after the lock period has ended.

#### `claim_rewards()`
Claims all available rewards for the user.

#### `emergency_unstake(amount: u64)`
Unstakes tokens before the lock period ends, with a penalty applied.

### Admin Functions

#### `initialize_staking(reward_rate_per_second, min_stake_amount, staking_period_seconds, emergency_penalty_percentage)`
Initializes the staking contract with the specified parameters.

#### `pause_staking()`
Pauses all staking operations.

#### `resume_staking()`
Resumes staking operations.

#### `update_reward_rate(new_reward_rate_per_second)`
Updates the reward rate per second.

#### `update_staking_period(new_period_seconds)`
Updates the minimum staking period.

## Dashboard Information

The dashboard displays:

### User Information
- **Wallet Balance**: Your current token balance
- **Staked Amount**: Amount currently staked
- **Available Rewards**: Rewards ready to be claimed
- **Staking Status**: Whether you can unstake or not
- **Lock End Time**: When your staking period ends

### Vault Information
- **Total Staked**: Total amount staked across all users
- **Reward Rate**: Current reward rate per second
- **Minimum Stake**: Minimum amount required to stake
- **Staking Period**: Lock period in seconds
- **Emergency Penalty**: Penalty percentage for emergency unstaking
- **Status**: Whether staking is active or paused

## Error Handling

The application includes comprehensive error handling for:
- Wallet connection issues
- Insufficient token balance
- Contract interaction failures
- Network connectivity problems
- Invalid input values

## Development

### Project Structure

```
src/
├── App.js              # Main application component
├── App.css             # Application styles
├── index.js            # Application entry point
├── stakingcontract.json # Contract ABI/IDL
└── index.css           # Global styles
```

### Key Dependencies

- `@solana/wallet-adapter-react`: Wallet connection
- `@solana/wallet-adapter-react-ui`: Wallet UI components
- `@coral-xyz/anchor`: Solana program interaction
- `@solana/spl-token`: Token operations
- `@solana/web3.js`: Solana blockchain interaction

### Customization

To customize the application:

1. **Styling**: Modify `App.css` for custom styling
2. **Contract**: Update the contract IDL in `stakingcontract.json`
3. **Token**: Change the token mint address in `App.js`
4. **Network**: Modify the RPC endpoint in `App.js`

## Troubleshooting

### Common Issues

1. **Wallet Not Connecting**: Ensure you have a Solana wallet installed and are on the correct network
2. **Transaction Fails**: Check your token balance and ensure you have enough SOL for transaction fees
3. **Contract Not Found**: Verify the program ID and ensure the contract is deployed
4. **Token Balance Not Showing**: Make sure you have the correct token mint address

### Debug Mode

Enable debug mode by opening browser developer tools and checking the console for detailed error messages.

## Security Notes

- This is a development version for testing purposes
- Always verify contract addresses before using in production
- Never share your private keys or seed phrases
- Test with small amounts first

## Support

For issues or questions:
1. Check the browser console for error messages
2. Verify your wallet connection
3. Ensure you have sufficient SOL for transaction fees
4. Check that the contract is properly deployed

## License

This project is for educational and development purposes.