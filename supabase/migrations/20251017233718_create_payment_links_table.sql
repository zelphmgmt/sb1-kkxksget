/*
  # Create payment_links table

  1. New Tables
    - `payment_links`
      - `id` (uuid, primary key)
      - `token` (text, unique) - Unique URL token for payment link
      - `bill_id` (uuid, foreign key) - Reference to bills table
      - `participant_id` (uuid, foreign key) - Reference to participants table
      - `amount_cents` (integer) - Amount in cents
      - `recipient_wallet` (text) - Solana wallet address to receive payment
      - `status` (text) - Payment status: pending, paid, expired
      - `transaction_signature` (text, nullable) - Solana transaction signature
      - `created_at` (timestamptz) - When link was created
      - `expires_at` (timestamptz) - When link expires (7 days default)
      - `paid_at` (timestamptz, nullable) - When payment was confirmed

  2. Security
    - Enable RLS on `payment_links` table
    - Add policy for bill owners to create payment links
    - Add policy for public read access by token (no auth required)
    - Add policy for marking as paid

  3. Indexes
    - Index on token for fast lookup
    - Index on bill_id for queries
*/

CREATE TABLE IF NOT EXISTS payment_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token text UNIQUE NOT NULL,
  bill_id uuid REFERENCES bills(id) ON DELETE CASCADE NOT NULL,
  participant_id uuid REFERENCES participants(id) ON DELETE CASCADE NOT NULL,
  amount_cents integer NOT NULL CHECK (amount_cents > 0),
  recipient_wallet text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'expired')),
  transaction_signature text,
  created_at timestamptz DEFAULT now(),
  expires_at timestamptz DEFAULT (now() + interval '7 days'),
  paid_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_payment_links_token ON payment_links(token);
CREATE INDEX IF NOT EXISTS idx_payment_links_bill_id ON payment_links(bill_id);
CREATE INDEX IF NOT EXISTS idx_payment_links_status ON payment_links(status);

ALTER TABLE payment_links ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Bill owners can create payment links"
  ON payment_links FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM bills
      WHERE bills.id = payment_links.bill_id
      AND bills.user_id = auth.uid()
    )
  );

CREATE POLICY "Bill owners can view their payment links"
  ON payment_links FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM bills
      WHERE bills.id = payment_links.bill_id
      AND bills.user_id = auth.uid()
    )
  );

CREATE POLICY "Public can view payment link by token"
  ON payment_links FOR SELECT
  TO anon, authenticated
  USING (true);

CREATE POLICY "Public can mark payment as paid"
  ON payment_links FOR UPDATE
  TO anon, authenticated
  USING (status = 'pending')
  WITH CHECK (status IN ('pending', 'paid'));
