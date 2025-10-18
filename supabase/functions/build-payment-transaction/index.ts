import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import {
  Connection,
  PublicKey,
  Transaction,
  TransactionInstruction,
  SystemProgram,
  LAMPORTS_PER_SOL,
} from "npm:@solana/web3.js@1.98.4";
import {
  getAssociatedTokenAddress,
  createTransferInstruction,
  TOKEN_PROGRAM_ID,
} from "npm:@solana/spl-token@0.4.14";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

const USDC_MINT = new PublicKey("4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU");
const TREASURY_WALLET = new PublicKey("GKbute2LkY1nMEEfZ8XdmTdQuAj56cGh4nB3sF582cAo");
const DEVNET_RPC = "https://api.devnet.solana.com";

interface RequestBody {
  token: string;
  payerWallet: string;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, {
      status: 200,
      headers: corsHeaders,
    });
  }

  try {
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_ANON_KEY") ?? ""
    );

    const { token, payerWallet }: RequestBody = await req.json();

    if (!token || !payerWallet) {
      return new Response(
        JSON.stringify({ error: "Missing token or payerWallet" }),
        {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    console.log("Building transaction for token:", token);
    console.log("Payer wallet:", payerWallet);

    const { data: paymentLink, error: fetchError } = await supabase
      .from("payment_links")
      .select("*")
      .eq("token", token)
      .maybeSingle();

    if (fetchError) {
      console.error("Error fetching payment link:", fetchError);
      return new Response(
        JSON.stringify({ error: "Failed to fetch payment link" }),
        {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    if (!paymentLink) {
      return new Response(
        JSON.stringify({ error: "Payment link not found" }),
        {
          status: 404,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    if (paymentLink.status === "paid") {
      return new Response(
        JSON.stringify({ error: "Payment already completed" }),
        {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    console.log("Payment link details:", {
      amount_cents: paymentLink.amount_cents,
      fee_cents: paymentLink.fee_cents,
      total_cents: paymentLink.total_cents,
      recipient_wallet: paymentLink.recipient_wallet,
    });

    const recipientAmountLamports = Math.floor((paymentLink.amount_cents / 100) * 1_000_000);
    const feeAmountLamports = Math.floor((paymentLink.fee_cents / 100) * 1_000_000);
    const totalAmountLamports = recipientAmountLamports + feeAmountLamports;

    console.log("Transaction amounts:", {
      recipientAmountLamports,
      feeAmountLamports,
      totalAmountLamports,
    });

    const connection = new Connection(DEVNET_RPC, "confirmed");
    const payerPubkey = new PublicKey(payerWallet);
    const recipientPubkey = new PublicKey(paymentLink.recipient_wallet);

    const payerTokenAccount = await getAssociatedTokenAddress(
      USDC_MINT,
      payerPubkey
    );

    const recipientTokenAccount = await getAssociatedTokenAddress(
      USDC_MINT,
      recipientPubkey
    );

    const treasuryTokenAccount = await getAssociatedTokenAddress(
      USDC_MINT,
      TREASURY_WALLET
    );

    console.log("Token accounts:", {
      payer: payerTokenAccount.toBase58(),
      recipient: recipientTokenAccount.toBase58(),
      treasury: treasuryTokenAccount.toBase58(),
    });

    const transaction = new Transaction();

    const transfer1 = createTransferInstruction(
      payerTokenAccount,
      recipientTokenAccount,
      payerPubkey,
      recipientAmountLamports,
      [],
      TOKEN_PROGRAM_ID
    );
    transaction.add(transfer1);

    const transfer2 = createTransferInstruction(
      payerTokenAccount,
      treasuryTokenAccount,
      payerPubkey,
      feeAmountLamports,
      [],
      TOKEN_PROGRAM_ID
    );
    transaction.add(transfer2);

    const memoInstruction = new TransactionInstruction({
      keys: [],
      programId: new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr"),
      data: Buffer.from(`splitfi:${token}`, "utf-8"),
    });
    transaction.add(memoInstruction);

    const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash();
    transaction.recentBlockhash = blockhash;
    transaction.feePayer = payerPubkey;

    const serialized = transaction.serialize({
      requireAllSignatures: false,
      verifySignatures: false,
    });
    const base64Transaction = serialized.toString("base64");

    console.log("Transaction built successfully");

    return new Response(
      JSON.stringify({
        transaction: base64Transaction,
        recipientWallet: paymentLink.recipient_wallet,
        feeWallet: TREASURY_WALLET.toBase58(),
        amounts: {
          recipientUSDC: paymentLink.amount_cents / 100,
          feeUSDC: paymentLink.fee_cents / 100,
          totalUSDC: paymentLink.total_cents / 100,
        },
        blockhash,
        lastValidBlockHeight,
      }),
      {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  } catch (error: any) {
    console.error("Error building transaction:", error);
    return new Response(
      JSON.stringify({ error: error.message || "Failed to build transaction" }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  }
});