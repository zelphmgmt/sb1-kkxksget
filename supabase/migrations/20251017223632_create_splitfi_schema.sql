/*
  # SplitFi Database Schema

  1. New Tables
    - `profiles`
      - `id` (uuid, primary key, references auth.users)
      - `wallet_address` (text) - User's receiving Solana wallet
      - `created_at` (timestamptz)
      - `updated_at` (timestamptz)
    
    - `bills`
      - `id` (uuid, primary key)
      - `user_id` (uuid, references profiles) - Bill creator
      - `title` (text)
      - `venue` (text)
      - `receipt_image_url` (text)
      - `receipt_text` (text) - OCR extracted text
      - `subtotal_cents` (int) - Subtotal in cents
      - `tax_cents` (int)
      - `tip_cents` (int)
      - `total_cents` (int)
      - `status` (text) - draft, pending, paid
      - `created_at` (timestamptz)
      - `updated_at` (timestamptz)
    
    - `items`
      - `id` (uuid, primary key)
      - `bill_id` (uuid, references bills)
      - `name` (text) - Item name
      - `qty` (float) - Quantity
      - `price_cents` (int) - Price in cents
      - `raw_line` (text) - Original OCR line
      - `created_at` (timestamptz)
    
    - `participants`
      - `id` (uuid, primary key)
      - `bill_id` (uuid, references bills)
      - `name` (text) - Participant name
      - `wallet_address` (text) - Solana wallet address
      - `created_at` (timestamptz)
    
    - `owed`
      - `id` (uuid, primary key)
      - `bill_id` (uuid, references bills)
      - `participant_id` (uuid, references participants)
      - `amount_cents` (int) - Amount owed in cents
      - `memo` (text)
      - `status` (text) - pending, paid
      - `solana_tx_signature` (text) - Transaction signature
      - `created_at` (timestamptz)
      - `updated_at` (timestamptz)
  
  2. Security
    - Enable RLS on all tables
    - Users can read/write their own profiles
    - Users can create bills and manage bills they created
    - Bills and related data are readable by anyone with the link (for sharing)
    - Only bill creators can update/delete bills
*/

-- Create profiles table
CREATE TABLE IF NOT EXISTS profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  wallet_address text,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own profile"
  ON profiles FOR SELECT
  TO authenticated
  USING (auth.uid() = id);

CREATE POLICY "Users can insert own profile"
  ON profiles FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = id);

CREATE POLICY "Users can update own profile"
  ON profiles FOR UPDATE
  TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

-- Create bills table
CREATE TABLE IF NOT EXISTS bills (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES profiles(id) ON DELETE CASCADE NOT NULL,
  title text NOT NULL,
  venue text,
  receipt_image_url text,
  receipt_text text,
  subtotal_cents int DEFAULT 0,
  tax_cents int DEFAULT 0,
  tip_cents int DEFAULT 0,
  total_cents int DEFAULT 0,
  status text DEFAULT 'draft',
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

ALTER TABLE bills ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone can view bills"
  ON bills FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "Users can create bills"
  ON bills FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Bill creators can update their bills"
  ON bills FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Bill creators can delete their bills"
  ON bills FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

-- Create items table
CREATE TABLE IF NOT EXISTS items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bill_id uuid REFERENCES bills(id) ON DELETE CASCADE NOT NULL,
  name text NOT NULL,
  qty float DEFAULT 1,
  price_cents int NOT NULL,
  raw_line text,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE items ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone can view items"
  ON items FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "Bill creators can manage items"
  ON items FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM bills
      WHERE bills.id = bill_id
      AND bills.user_id = auth.uid()
    )
  );

CREATE POLICY "Bill creators can update items"
  ON items FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM bills
      WHERE bills.id = bill_id
      AND bills.user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM bills
      WHERE bills.id = bill_id
      AND bills.user_id = auth.uid()
    )
  );

CREATE POLICY "Bill creators can delete items"
  ON items FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM bills
      WHERE bills.id = bill_id
      AND bills.user_id = auth.uid()
    )
  );

-- Create participants table
CREATE TABLE IF NOT EXISTS participants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bill_id uuid REFERENCES bills(id) ON DELETE CASCADE NOT NULL,
  name text NOT NULL,
  wallet_address text,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE participants ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone can view participants"
  ON participants FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "Bill creators can manage participants"
  ON participants FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM bills
      WHERE bills.id = bill_id
      AND bills.user_id = auth.uid()
    )
  );

CREATE POLICY "Bill creators can update participants"
  ON participants FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM bills
      WHERE bills.id = bill_id
      AND bills.user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM bills
      WHERE bills.id = bill_id
      AND bills.user_id = auth.uid()
    )
  );

CREATE POLICY "Bill creators can delete participants"
  ON participants FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM bills
      WHERE bills.id = bill_id
      AND bills.user_id = auth.uid()
    )
  );

-- Create owed table
CREATE TABLE IF NOT EXISTS owed (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bill_id uuid REFERENCES bills(id) ON DELETE CASCADE NOT NULL,
  participant_id uuid REFERENCES participants(id) ON DELETE CASCADE NOT NULL,
  amount_cents int NOT NULL,
  memo text,
  status text DEFAULT 'pending',
  solana_tx_signature text,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

ALTER TABLE owed ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone can view owed records"
  ON owed FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "Bill creators can manage owed records"
  ON owed FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM bills
      WHERE bills.id = bill_id
      AND bills.user_id = auth.uid()
    )
  );

CREATE POLICY "Bill creators can update owed records"
  ON owed FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM bills
      WHERE bills.id = bill_id
      AND bills.user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM bills
      WHERE bills.id = bill_id
      AND bills.user_id = auth.uid()
    )
  );

CREATE POLICY "Bill creators can delete owed records"
  ON owed FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM bills
      WHERE bills.id = bill_id
      AND bills.user_id = auth.uid()
    )
  );

-- Create indexes for performance
CREATE INDEX IF NOT EXISTS bills_user_id_idx ON bills(user_id);
CREATE INDEX IF NOT EXISTS items_bill_id_idx ON items(bill_id);
CREATE INDEX IF NOT EXISTS participants_bill_id_idx ON participants(bill_id);
CREATE INDEX IF NOT EXISTS owed_bill_id_idx ON owed(bill_id);
CREATE INDEX IF NOT EXISTS owed_participant_id_idx ON owed(participant_id);