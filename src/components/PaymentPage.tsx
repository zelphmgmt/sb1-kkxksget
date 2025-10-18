import { useEffect, useState } from 'react';
import { CheckCircle, AlertTriangle, Loader2, ExternalLink, Lock, Copy, ArrowRight } from 'lucide-react';
import { formatUSDC } from '../lib/solana';
import { supabase } from '../lib/supabase';
import { generateQRCode } from '../lib/paymentLinks';
import type { Database } from '../lib/database.types';
import { Transaction, Connection } from '@solana/web3.js';

type PaymentLink = Database['public']['Tables']['payment_links']['Row'];
type Bill = Database['public']['Tables']['bills']['Row'];
type Participant = Database['public']['Tables']['participants']['Row'];

interface PaymentPageProps {
  token: string;
}

declare global {
  interface Window {
    solana?: {
      isPhantom?: boolean;
      connect: () => Promise<{ publicKey: { toString: () => string } }>;
      signAndSendTransaction: (transaction: Transaction) => Promise<{ signature: string }>;
    };
    backpack?: {
      isBackpack?: boolean;
      connect: () => Promise<{ publicKey: { toString: () => string } }>;
      signAndSendTransaction: (transaction: Transaction) => Promise<{ signature: string }>;
    };
  }
}

const DEVNET_RPC = 'https://api.devnet.solana.com';

export const PaymentPage = ({ token }: PaymentPageProps) => {
  const [loading, setLoading] = useState(true);
  const [paymentLink, setPaymentLink] = useState<PaymentLink | null>(null);
  const [bill, setBill] = useState<Bill | null>(null);
  const [participant, setParticipant] = useState<Participant | null>(null);
  const [qrCode, setQrCode] = useState('');
  const [error, setError] = useState('');
  const [connecting, setConnecting] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [walletAddress, setWalletAddress] = useState('');
  const [transactionSignature, setTransactionSignature] = useState('');
  const [paymentComplete, setPaymentComplete] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    loadPaymentData();
  }, [token]);

  const loadPaymentData = async () => {
    try {
      const { data: linkData, error: linkError } = await supabase
        .from('payment_links')
        .select('*')
        .eq('token', token)
        .maybeSingle();

      if (linkError) {
        setError('Failed to load payment details');
        setLoading(false);
        return;
      }

      if (!linkData) {
        setError('Payment link not found');
        setLoading(false);
        return;
      }

      if (linkData.status === 'paid') {
        setPaymentComplete(true);
        setTransactionSignature(linkData.transaction_signature || '');
      }

      const now = new Date();
      const expiresAt = new Date(linkData.expires_at || '');
      if (now > expiresAt && linkData.status !== 'paid') {
        setError('This payment link has expired');
        setLoading(false);
        return;
      }

      setPaymentLink(linkData);

      const { data: billData } = await supabase
        .from('bills')
        .select('*')
        .eq('id', linkData.bill_id)
        .single();

      if (billData) {
        setBill(billData);
      }

      const { data: participantData } = await supabase
        .from('participants')
        .select('*')
        .eq('id', linkData.participant_id)
        .single();

      if (participantData) {
        setParticipant(participantData);
      }

      const pageUrl = `${window.location.origin}/pay/${token}`;
      const qrCodeData = await generateQRCode(pageUrl);
      setQrCode(qrCodeData);

      setLoading(false);
    } catch (err: any) {
      setError('An unexpected error occurred');
      setLoading(false);
    }
  };

  const connectWallet = async (walletType: 'phantom' | 'backpack') => {
    setConnecting(true);
    setError('');

    try {
      const wallet = walletType === 'phantom' ? window.solana : window.backpack;

      if (!wallet) {
        const installUrl =
          walletType === 'phantom'
            ? 'https://phantom.app/'
            : 'https://backpack.app/';
        setError(
          `${walletType === 'phantom' ? 'Phantom' : 'Backpack'} wallet not found. Please install it first.`
        );
        window.open(installUrl, '_blank');
        setConnecting(false);
        return;
      }

      const response = await wallet.connect();
      const address = response.publicKey.toString();
      setWalletAddress(address);

      await processPayment(address, walletType);
    } catch (err: any) {
      setError(err.message || 'Failed to connect wallet');
      setConnecting(false);
    }
  };

  const processPayment = async (payerWallet: string, walletType: 'phantom' | 'backpack') => {
    if (!paymentLink) return;

    setProcessing(true);
    setError('');

    try {
      const buildResponse = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/build-payment-transaction`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}`,
          },
          body: JSON.stringify({
            token,
            payerWallet,
          }),
        }
      );

      if (!buildResponse.ok) {
        const errorData = await buildResponse.json();
        throw new Error(errorData.error || 'Failed to build transaction');
      }

      const { transaction: base64Transaction } = await buildResponse.json();

      const transactionBuffer = Buffer.from(base64Transaction, 'base64');
      const transaction = Transaction.from(transactionBuffer);

      const wallet = walletType === 'phantom' ? window.solana : window.backpack;
      if (!wallet) {
        throw new Error('Wallet not found');
      }

      const { signature } = await wallet.signAndSendTransaction(transaction);

      const connection = new Connection(DEVNET_RPC, 'confirmed');
      await connection.confirmTransaction(signature, 'confirmed');

      const { error: updateError } = await supabase
        .from('payment_links')
        .update({
          status: 'paid',
          transaction_signature: signature,
          paid_at: new Date().toISOString(),
        })
        .eq('token', token);

      if (updateError) {
        throw new Error('Failed to update payment status');
      }

      await supabase
        .from('owed')
        .update({ status: 'paid', solana_tx_signature: signature })
        .eq('bill_id', paymentLink.bill_id)
        .eq('participant_id', paymentLink.participant_id);

      setTransactionSignature(signature);
      setPaymentComplete(true);
      setProcessing(false);
    } catch (err: any) {
      let errorMessage = 'Payment failed. Please try again.';

      if (err.message?.includes('User rejected')) {
        errorMessage = 'Payment cancelled by user';
      } else if (err.message?.includes('Insufficient funds') || err.message?.includes('insufficient')) {
        errorMessage = `Insufficient USDC balance. You need ${paymentLink.total_cents / 100} USDC in your wallet.`;
      } else if (err.message) {
        errorMessage = err.message;
      }

      setError(errorMessage);
      setProcessing(false);
    }
  };

  const handleCopyWallet = () => {
    if (paymentLink) {
      navigator.clipboard.writeText(paymentLink.recipient_wallet);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleMarkAsPaid = async () => {
    if (!paymentLink) return;

    const confirmed = confirm(
      'Have you sent the payment? This will mark the payment as complete.'
    );

    if (!confirmed) return;

    setProcessing(true);

    try {
      const { error } = await supabase
        .from('payment_links')
        .update({
          status: 'paid',
          paid_at: new Date().toISOString(),
        })
        .eq('token', token);

      if (error) throw error;

      await supabase
        .from('owed')
        .update({ status: 'paid' })
        .eq('bill_id', paymentLink.bill_id)
        .eq('participant_id', paymentLink.participant_id);

      setPaymentComplete(true);
    } catch (err: any) {
      setError('Failed to update payment status');
    }

    setProcessing(false);
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center">
        <div className="relative">
          <div className="w-16 h-16 border-4 border-slate-800 border-t-cyan-500 rounded-full animate-spin"></div>
          <div className="absolute inset-0 w-16 h-16 border-4 border-transparent border-t-sky-500 rounded-full animate-spin" style={{ animationDuration: '1.5s' }}></div>
        </div>
      </div>
    );
  }

  if (error && !paymentLink) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-slate-900/80 backdrop-blur-xl border border-white/10 rounded-3xl shadow-2xl p-8">
          <div className="text-center">
            <div className="w-20 h-20 bg-red-500/20 rounded-full flex items-center justify-center mx-auto mb-6">
              <AlertTriangle className="w-12 h-12 text-red-400" />
            </div>
            <h1 className="text-3xl font-bold text-slate-100 mb-3">Payment Not Found</h1>
            <p className="text-slate-400 text-lg">{error}</p>
          </div>
        </div>
      </div>
    );
  }

  if (paymentComplete) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4">
        <div className="max-w-md w-full">
          <div className="bg-slate-900/80 backdrop-blur-xl border border-white/10 rounded-3xl shadow-2xl shadow-emerald-500/20 overflow-hidden">
            <div className="bg-gradient-to-br from-emerald-500 to-teal-600 p-12">
              <div className="text-center">
                <div className="w-24 h-24 bg-white/20 backdrop-blur-sm rounded-full flex items-center justify-center mx-auto mb-6 animate-[scale-in_0.5s_ease-out]">
                  <CheckCircle className="w-16 h-16 text-white" />
                </div>
                <h1 className="text-4xl font-black text-white mb-2">Payment Confirmed!</h1>
                <p className="text-emerald-50 text-lg">
                  ${formatUSDC(paymentLink?.total_cents || paymentLink?.amount_cents || 0)} USDC
                </p>
              </div>
            </div>

            <div className="p-8">
              {transactionSignature && !transactionSignature.startsWith('devnet_demo') && (
                <div className="mb-6">
                  <div className="text-sm text-slate-400 mb-2">Transaction Signature</div>
                  <div className="bg-slate-800/50 rounded-xl p-4 font-mono text-xs text-slate-300 break-all mb-4">
                    {transactionSignature}
                  </div>
                  <a
                    href={`https://explorer.solana.com/tx/${transactionSignature}?cluster=devnet`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-center gap-2 w-full px-6 py-4 bg-gradient-to-r from-sky-500 to-cyan-500 hover:from-sky-600 hover:to-cyan-600 text-white font-bold rounded-xl transition-all duration-300 hover:-translate-y-0.5 shadow-lg shadow-sky-500/30"
                  >
                    View on Solscan
                    <ExternalLink className="w-5 h-5" />
                  </a>
                </div>
              )}

              {transactionSignature && transactionSignature.startsWith('devnet_demo') && (
                <div className="bg-blue-500/10 border border-blue-500/30 rounded-xl p-4">
                  <p className="text-blue-300 text-sm text-center">
                    <span className="font-semibold">Demo Mode:</span> Demonstration transaction on Solana Devnet
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  const isExpired = paymentLink && new Date(paymentLink.expires_at || '') < new Date();
  const totalAmount = paymentLink?.total_cents || paymentLink?.amount_cents || 0;

  return (
    <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4 md:p-10">
      <div className="w-full max-w-[500px]">
        <div className="bg-slate-900/80 backdrop-blur-xl border border-white/10 rounded-3xl shadow-2xl shadow-sky-500/10 overflow-hidden">

          <div className="bg-gradient-to-br from-sky-500 to-cyan-600 p-8 md:p-12">
            <div className="text-sky-50/90 text-sm mb-2 uppercase tracking-wide">Payment Request</div>
            <h1 className="text-2xl md:text-3xl font-bold text-white mb-1">{bill?.title || 'Bill Payment'}</h1>
            {participant && (
              <p className="text-sky-50/80 text-sm">For: {participant.name}</p>
            )}

            <div className="mt-8 text-center">
              <div className="text-6xl md:text-7xl font-black text-white mb-2">
                ${formatUSDC(totalAmount)}
              </div>
              <p className="text-sky-50/70 text-sm">USDC on Solana</p>
            </div>
          </div>

          <div className="bg-slate-900/95 backdrop-blur-xl border-x border-white/5 p-8">
            <div className="text-xs uppercase tracking-wider text-slate-400 mb-4">Payment Breakdown</div>

            <div className="space-y-3">
              <div className="flex justify-between items-center text-lg">
                <span className="text-slate-300">Your share</span>
                <span className="text-slate-100 font-semibold">${formatUSDC(paymentLink?.amount_cents || 0)}</span>
              </div>

              {paymentLink && paymentLink.fee_cents > 0 && (
                <div className="flex justify-between items-center text-sm">
                  <span className="text-slate-400">Platform fee ({(paymentLink.fee_bps / 100).toFixed(1)}%)</span>
                  <span className="text-slate-400">+${formatUSDC(paymentLink.fee_cents)}</span>
                </div>
              )}

              <div className="border-t border-slate-800 pt-3 flex justify-between items-center">
                <span className="text-xl font-bold text-slate-100">Total</span>
                <span className="text-2xl font-bold bg-gradient-to-r from-sky-400 to-cyan-400 bg-clip-text text-transparent">
                  ${formatUSDC(totalAmount)}
                </span>
              </div>
            </div>
          </div>

          <div className="p-8 bg-slate-900/95">
            {error && (
              <div className="mb-6 bg-red-500/10 border border-red-500/30 rounded-xl p-4 flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-red-400 flex-shrink-0 mt-0.5" />
                <p className="text-red-300 text-sm">{error}</p>
              </div>
            )}

            {processing && (
              <div className="mb-6 bg-cyan-500/10 border border-cyan-500/30 rounded-xl p-4">
                <div className="flex items-center gap-3">
                  <div className="relative">
                    <div className="w-5 h-5 border-2 border-cyan-500/30 border-t-cyan-400 rounded-full animate-spin"></div>
                  </div>
                  <div>
                    <p className="text-cyan-300 text-sm font-semibold">Confirming payment...</p>
                    <p className="text-cyan-400/70 text-xs mt-1">Please approve in your wallet</p>
                  </div>
                </div>
              </div>
            )}

            {!isExpired && !walletAddress ? (
              <div className="space-y-4">
                <button
                  onClick={() => connectWallet('phantom')}
                  disabled={connecting || processing}
                  className="w-full h-16 flex items-center justify-center gap-3 bg-gradient-to-r from-purple-600 to-purple-500 hover:from-purple-700 hover:to-purple-600 text-white font-bold text-lg rounded-2xl transition-all duration-300 hover:-translate-y-0.5 hover:shadow-xl hover:shadow-purple-500/40 shadow-lg shadow-purple-500/30 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:translate-y-0"
                >
                  {connecting ? (
                    <>
                      <div className="w-6 h-6 border-2 border-white/30 border-t-white rounded-full animate-spin"></div>
                      Connecting...
                    </>
                  ) : (
                    <>
                      <svg className="w-6 h-6" viewBox="0 0 128 128" fill="currentColor">
                        <path d="M98.7 39.8l-14.9 14.9c-1.3 1.3-3.4 1.3-4.7 0L64 39.6l-15.1 15.1c-1.3 1.3-3.4 1.3-4.7 0L29.3 39.8c-1.3-1.3-1.3-3.4 0-4.7L44.2 20c1.3-1.3 3.4-1.3 4.7 0L64 35.1 79.1 20c1.3-1.3 3.4-1.3 4.7 0l14.9 14.9c1.4 1.3 1.4 3.5 0 4.9z" />
                        <path d="M98.7 88.2l-14.9-14.9c-1.3-1.3-3.4-1.3-4.7 0L64 88.4 48.9 73.3c-1.3-1.3-3.4-1.3-4.7 0L29.3 88.2c-1.3 1.3-1.3 3.4 0 4.7L44.2 108c1.3 1.3 3.4 1.3 4.7 0L64 92.9 79.1 108c1.3 1.3 3.4 1.3 4.7 0l14.9-14.9c1.4-1.3 1.4-3.4 0-4.9z" />
                      </svg>
                      Pay with Phantom
                    </>
                  )}
                </button>

                <button
                  onClick={() => connectWallet('backpack')}
                  disabled={connecting || processing}
                  className="w-full h-16 flex items-center justify-center gap-3 bg-gradient-to-r from-orange-600 to-red-600 hover:from-orange-700 hover:to-red-700 text-white font-bold text-lg rounded-2xl transition-all duration-300 hover:-translate-y-0.5 hover:shadow-xl hover:shadow-orange-500/40 shadow-lg shadow-orange-500/30 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:translate-y-0"
                >
                  {connecting ? (
                    <>
                      <div className="w-6 h-6 border-2 border-white/30 border-t-white rounded-full animate-spin"></div>
                      Connecting...
                    </>
                  ) : (
                    <>
                      <span className="text-2xl">🎒</span>
                      Pay with Backpack
                    </>
                  )}
                </button>

                <details className="group mt-6">
                  <summary className="cursor-pointer text-sm text-slate-400 hover:text-slate-300 transition-colors text-center py-2">
                    Pay manually instead
                  </summary>
                  <div className="mt-4 space-y-4">
                    {qrCode && (
                      <div className="flex justify-center mb-4">
                        <div className="bg-white p-4 rounded-xl">
                          <img src={qrCode} alt="Payment QR Code" className="w-40 h-40" />
                        </div>
                      </div>
                    )}

                    <div className="bg-slate-800/50 rounded-xl p-4">
                      <div className="text-xs text-slate-400 mb-2 uppercase tracking-wide">Recipient Wallet</div>
                      <div className="font-mono text-xs text-slate-300 break-all mb-3">
                        {paymentLink?.recipient_wallet}
                      </div>
                      <button
                        onClick={handleCopyWallet}
                        className="w-full flex items-center justify-center gap-2 px-4 py-3 bg-slate-700 hover:bg-slate-600 border border-slate-600 rounded-lg transition-all text-sm font-medium"
                      >
                        {copied ? (
                          <>
                            <CheckCircle className="w-4 h-4 text-emerald-400" />
                            <span className="text-slate-200">Copied!</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-4 h-4 text-slate-300" />
                            <span className="text-slate-200">Copy Address</span>
                          </>
                        )}
                      </button>
                    </div>

                    <button
                      onClick={handleMarkAsPaid}
                      disabled={processing}
                      className="w-full px-6 py-3 bg-gradient-to-r from-sky-500 to-cyan-500 hover:from-sky-600 hover:to-cyan-600 text-white font-bold rounded-xl transition-all duration-300 disabled:opacity-50"
                    >
                      {processing ? 'Processing...' : "I've Paid"}
                    </button>
                  </div>
                </details>
              </div>
            ) : isExpired ? (
              <div className="bg-red-500/10 border border-red-500/30 rounded-xl p-6 text-center">
                <AlertTriangle className="w-12 h-12 text-red-400 mx-auto mb-3" />
                <p className="text-red-300 font-semibold">This payment link has expired</p>
              </div>
            ) : null}
          </div>

          <div className="bg-slate-800/50 backdrop-blur-sm p-6 rounded-b-3xl">
            <div className="flex items-center justify-between text-sm text-slate-400">
              <div className="flex items-center gap-2">
                <Lock className="w-4 h-4" />
                <span>Secure payment powered by Solana</span>
              </div>
              {paymentLink && (
                <span className="text-xs">
                  Expires {new Date(paymentLink.expires_at || '').toLocaleDateString()}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
