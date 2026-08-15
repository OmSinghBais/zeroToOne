# 💐 The Praise Board

A decentralized tipping application where commuters send small ETH tips to Ifeoma for maintaining bus timetables — with no centralized platform taking a cut.

## Problem Statement

Ifeoma maintains bus timetables online for her city. People want to send her small tips without a centralized platform taking a cut. The Praise Board lets supporters connect a MetaMask wallet, send Sepolia ETH with a short note, and appear on a live supporter wall — all powered by blockchain events.

## Architecture

```
┌─────────────┐     ┌───────────────────┐     ┌──────────────┐
│   Frontend   │────▶│  PraiseBoard.sol  │────▶│   Sepolia    │
│   (Next.js)  │◀────│   (Smart Contract)│◀────│  Blockchain  │
└─────────────┘     └───────────────────┘     └──────────────┘
       │                                              │
       │         TipSent Event Logs                   │
       └──────────────────────────────────────────────┘
```

### Supporter Wall: Event-Log Sourced (Critical Design Decision)

The supporter wall is populated **exclusively from decoded `TipSent` blockchain event logs** — NOT from a backend, database, or optimistic local state.

- **Historical entries**: Fetched via `publicClient.getLogs()` from the deployment block
- **Live updates**: Observed via `watchContractEvent()` subscription
- **Deduplication**: By `transactionHash + logIndex`
- The wall does NOT use `setSupporters(prev => [...prev, submittedTip])` after sending a transaction
- React state contains decoded event data for rendering, but every supporter entry originates from a blockchain event log

This architecture ensures the blockchain is the single source of truth.

## Tech Stack

| Layer            | Technology                          |
|------------------|-------------------------------------|
| Smart Contracts  | Solidity ^0.8.24, OpenZeppelin      |
| Development      | Hardhat                             |
| Blockchain       | Ethereum Sepolia Testnet            |
| Frontend         | Next.js 14, TypeScript              |
| Web3 Integration | wagmi v2, viem                      |
| Wallet           | MetaMask (injected connector)       |
| RPC              | QuickNode (via environment variable)|

## Design Decisions

### Why `msg.sender` is used
The supporter address comes from `msg.sender` — the actual transaction signer. This cannot be spoofed by a caller passing a fake address argument. It ensures cryptographic authenticity.

### Why `msg.value` is used
The tip amount comes from `msg.value` — the actual ETH attached to the transaction. This prevents a caller from claiming they sent more than they did. The emitted event amount matches exactly what was transferred.

### Why note validation exists on-chain
The contract enforces `MAX_NOTE_LENGTH = 280` bytes. Frontend validation improves UX, but the contract is authoritative. A malicious caller bypassing the frontend still cannot submit an oversized note.

### Why events are the source of truth
Instead of storing an array of tips in contract storage (which costs gas and centralizes reads), the contract emits `TipSent` events. The frontend reads these events directly from the blockchain. This is cheaper, more decentralized, and more transparent.

### Who can withdraw and why
Only the `owner` (set immutably at deployment to `msg.sender`) can call `withdraw()`. The function is protected by `onlyOwner` modifier and OpenZeppelin's `ReentrancyGuard`. This ensures only Ifeoma receives the accumulated tips.

## Local Setup

### Prerequisites

- Node.js ≥ 22 (use `nvm use 22`)
- MetaMask browser extension

### 1. Install root dependencies (Hardhat)

```bash
cd praise-board
npm install
```

### 2. Compile smart contracts

```bash
npm run compile
```

### 3. Run tests

```bash
npm run test
```

### 4. Install frontend dependencies

```bash
cd frontend
npm install
```

### 5. Configure frontend environment

```bash
cp .env.example .env.local
```

Edit `frontend/.env.local`:

```
NEXT_PUBLIC_CONTRACT_ADDRESS=<deployed contract address>
NEXT_PUBLIC_SEPOLIA_RPC_URL=<your QuickNode Sepolia endpoint>
NEXT_PUBLIC_DEPLOYMENT_BLOCK=<deployment block number>
```

### 6. Run the frontend

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000)

## Environment Variables

### Root `.env` (for deployment)

| Variable          | Description                           |
|-------------------|---------------------------------------|
| `SEPOLIA_RPC_URL` | QuickNode or Alchemy Sepolia RPC URL  |
| `PRIVATE_KEY`     | Deployer wallet private key (burner!) |

### Frontend `.env.local`

| Variable                          | Description                          |
|-----------------------------------|--------------------------------------|
| `NEXT_PUBLIC_CONTRACT_ADDRESS`    | Deployed PraiseBoard contract address|
| `NEXT_PUBLIC_SEPOLIA_RPC_URL`    | Sepolia RPC URL for frontend reads   |
| `NEXT_PUBLIC_DEPLOYMENT_BLOCK`   | Block number at contract deployment  |

> ⚠️ Never commit `.env` or `.env.local`. Both are gitignored.

## Contract Deployment

### Deploy to Sepolia

1. Create a `.env` file in the project root:
   ```
   SEPOLIA_RPC_URL=https://your-quicknode-sepolia-endpoint
   PRIVATE_KEY=your-burner-wallet-private-key
   ```

2. Fund the wallet with Sepolia ETH from a faucet

3. Deploy:
   ```bash
   npm run deploy:sepolia
   ```

4. Copy the printed contract address into `frontend/.env.local`

### Deployed Contract Address

**Deployment status: Pending Sepolia deployment**

_The contract address and deployment block will be recorded here after deployment._

## Testing

```bash
npm run test
```

Tests cover:
- Deployment owner verification
- Successful tip with correct event fields
- Event supporter equals `msg.sender`
- Event amount equals `msg.value`
- Note emitted correctly in event
- Note too long reverts (`NoteTooLong`)
- Zero-value tip reverts (`TipMustBeGreaterThanZero`)
- Non-owner cannot withdraw (`NotOwner`)
- Owner can withdraw with correct balance
- Nothing-to-withdraw reverts (`NothingToWithdraw`)
- Reentrancy protection via `ReentrancyGuard`

## License

MIT
