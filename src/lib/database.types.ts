export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export interface Database {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string
          wallet_address: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id: string
          wallet_address?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          wallet_address?: string | null
          created_at?: string
          updated_at?: string
        }
      }
      bills: {
        Row: {
          id: string
          user_id: string
          title: string
          venue: string | null
          receipt_image_url: string | null
          receipt_text: string | null
          subtotal_cents: number
          tax_cents: number
          tip_cents: number
          total_cents: number
          status: string
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id: string
          title: string
          venue?: string | null
          receipt_image_url?: string | null
          receipt_text?: string | null
          subtotal_cents?: number
          tax_cents?: number
          tip_cents?: number
          total_cents?: number
          status?: string
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          title?: string
          venue?: string | null
          receipt_image_url?: string | null
          receipt_text?: string | null
          subtotal_cents?: number
          tax_cents?: number
          tip_cents?: number
          total_cents?: number
          status?: string
          created_at?: string
          updated_at?: string
        }
      }
      items: {
        Row: {
          id: string
          bill_id: string
          name: string
          qty: number
          price_cents: number
          raw_line: string | null
          created_at: string
        }
        Insert: {
          id?: string
          bill_id: string
          name: string
          qty?: number
          price_cents: number
          raw_line?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          bill_id?: string
          name?: string
          qty?: number
          price_cents?: number
          raw_line?: string | null
          created_at?: string
        }
      }
      participants: {
        Row: {
          id: string
          bill_id: string
          name: string
          wallet_address: string | null
          created_at: string
        }
        Insert: {
          id?: string
          bill_id: string
          name: string
          wallet_address?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          bill_id?: string
          name?: string
          wallet_address?: string | null
          created_at?: string
        }
      }
      owed: {
        Row: {
          id: string
          bill_id: string
          participant_id: string
          amount_cents: number
          memo: string | null
          status: string
          solana_tx_signature: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          bill_id: string
          participant_id: string
          amount_cents: number
          memo?: string | null
          status?: string
          solana_tx_signature?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          bill_id?: string
          participant_id?: string
          amount_cents?: number
          memo?: string | null
          status?: string
          solana_tx_signature?: string | null
          created_at?: string
          updated_at?: string
        }
      }
    }
  }
}
