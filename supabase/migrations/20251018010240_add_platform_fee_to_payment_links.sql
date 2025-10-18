/*
  # Add Platform Fee Support to Payment Links

  1. Changes
    - Add `fee_cents` column to payment_links table (platform fee amount)
    - Add `total_cents` column to payment_links table (amount + fee)
    - Add `fee_bps` column to payment_links table (fee percentage in basis points)

  2. Notes
    - fee_cents: Platform fee charged (e.g., 49 cents for 2% of $24.50)
    - total_cents: Total amount user pays (amount_cents + fee_cents)
    - fee_bps: Fee percentage in basis points (200 = 2%, 150 = 1.5%)
*/

ALTER TABLE payment_links 
  ADD COLUMN IF NOT EXISTS fee_cents INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total_cents INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS fee_bps INTEGER DEFAULT 200;

-- Update existing records to calculate fee and total
UPDATE payment_links 
SET 
  fee_bps = 200,
  fee_cents = ROUND((amount_cents * 200.0) / 10000.0),
  total_cents = amount_cents + ROUND((amount_cents * 200.0) / 10000.0)
WHERE fee_cents = 0;
