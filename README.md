# SplitFi - Peer-to-Peer Bill Splitting with Solana

A production-ready bill splitting application powered by Solana USDC payments, built with React, TypeScript, Tailwind CSS, and Supabase.

## Features

- **Authentication**: Supabase email/password auth with user profiles
- **Bill Management**: Create bills with receipt uploads, line items, tax, and tips
- **Participant Management**: Add friends with Solana wallet addresses
- **Real-time Updates**: Live bill status updates via Supabase realtime
- **Solana Integration**: Connect Phantom wallet for USDC payments on mainnet
- **Responsive Design**: Mobile-first UI with modern aesthetics

## Tech Stack

- **Frontend**: React 18, TypeScript, Tailwind CSS, Vite
- **Backend**: Supabase (Auth, Database, Storage, Realtime)
- **Blockchain**: Solana Web3.js, SPL Token
- **Icons**: Lucide React

## Database Schema

- `profiles` - User profiles with wallet addresses
- `bills` - Bill records with totals and status
- `items` - Line items on bills
- `participants` - People splitting the bill
- `owed` - Individual payment records with tx signatures

## Environment Variables

Already configured in `.env`:
- `VITE_SUPABASE_URL` - Your Supabase project URL
- `VITE_SUPABASE_ANON_KEY` - Supabase anonymous key

## Setup Instructions

1. **Install dependencies**:
   ```bash
   npm install
   ```

2. **Run development server**:
   ```bash
   npm run dev
   ```

3. **Build for production**:
   ```bash
   npm run build
   ```

## Implementation Notes

### Current Implementation

The app includes:
- Full authentication flow with automatic profile creation
- Bill creation with receipt upload to Supabase Storage
- Dashboard with real-time bill updates
- Bill detail view with participant management
- Phantom wallet connection support
- Mobile-responsive UI with modern design

### Future Enhancements

The following features are scaffolded but require additional implementation:

1. **Replicate OCR Integration**
   - Add `VITE_REPLICATE_API_KEY` to `.env`
   - Implement backend API route to call Replicate
   - Parse OCR results and auto-populate bill data

2. **Solana Smart Contract**
   - Deploy Anchor program with escrow PDA
   - Implement 1% fee deduction logic
   - Add USDC transfer with SPL Token instructions

3. **Payment Flow**
   - Create Solana Pay QR codes/links
   - Sign and send USDC transactions
   - Handle transaction confirmations

4. **Helius Webhook**
   - Set up webhook endpoint to listen for tx signatures
   - Update `owed` records when payments confirmed
   - Mark bills as paid when all participants settle

5. **Item Assignment**
   - Add checkbox UI for participants to select items
   - Calculate proportional tax/tip splits
   - Auto-generate `owed` records based on selections

## Platform Fee

The app is designed to deduct a 1% platform fee on all payments via the Solana smart contract. Update `PLATFORM_FEE_WALLET` in `src/lib/solana.ts` with your actual wallet address.

## Solana Configuration

Current settings in `src/lib/solana.ts`:
- Network: Mainnet-beta
- USDC Mint: `EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v`
- Platform fee: 1%

## Security

- Non-custodial: Users control their own wallets
- RLS enabled on all Supabase tables
- Authenticated users can only modify their own bills
- Public read access for bill sharing

## License

MIT
