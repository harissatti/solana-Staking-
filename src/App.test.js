import React from 'react';
import { render, screen } from '@testing-library/react';
import App from './App';

// Mock the wallet adapters
jest.mock('@solana/wallet-adapter-react', () => ({
  ConnectionProvider: ({ children }) => <div data-testid="connection-provider">{children}</div>,
  WalletProvider: ({ children }) => <div data-testid="wallet-provider">{children}</div>,
  useConnection: () => ({ connection: {} }),
  useWallet: () => ({ publicKey: null, signTransaction: null, signAllTransactions: null }),
}));

jest.mock('@solana/wallet-adapter-react-ui', () => ({
  WalletModalProvider: ({ children }) => <div data-testid="wallet-modal-provider">{children}</div>,
  WalletMultiButton: () => <button data-testid="wallet-button">Connect Wallet</button>,
}));

jest.mock('@solana/wallet-adapter-wallets', () => ({
  PhantomWalletAdapter: jest.fn(),
  SolflareWalletAdapter: jest.fn(),
}));

jest.mock('@solana/web3.js', () => ({
  clusterApiUrl: jest.fn(() => 'https://api.devnet.solana.com'),
  PublicKey: jest.fn(),
  SystemProgram: { programId: '11111111111111111111111111111111' },
}));

jest.mock('@coral-xyz/anchor', () => ({
  AnchorProvider: jest.fn(),
  Program: jest.fn(),
  BN: jest.fn(),
}));

jest.mock('@solana/spl-token', () => ({
  TOKEN_PROGRAM_ID: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
  getAssociatedTokenAddress: jest.fn(),
  getAccount: jest.fn(),
}));

test('renders app without crashing', () => {
  render(<App />);
  const connectionProvider = screen.getByTestId('connection-provider');
  expect(connectionProvider).toBeInTheDocument();
});

test('renders wallet provider', () => {
  render(<App />);
  const walletProvider = screen.getByTestId('wallet-provider');
  expect(walletProvider).toBeInTheDocument();
});

test('renders wallet modal provider', () => {
  render(<App />);
  const walletModalProvider = screen.getByTestId('wallet-modal-provider');
  expect(walletModalProvider).toBeInTheDocument();
});