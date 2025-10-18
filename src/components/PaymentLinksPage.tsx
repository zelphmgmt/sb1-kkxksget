import { useEffect, useState } from 'react';
import { ArrowLeft, Copy, CheckCircle, Link as LinkIcon, QrCode, AlertTriangle, MessageCircle, Send } from 'lucide-react';
import { formatUSDC } from '../lib/solana';
import { generatePaymentLink, generateQRCode } from '../lib/paymentLinks';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { useNavigate } from './useNavigate';
import type { Database } from '../lib/database.types';

type Bill = Database['public']['Tables']['bills']['Row'];
type Participant = Database['public']['Tables']['participants']['Row'];
type Owed = Database['public']['Tables']['owed']['Row'];

interface PaymentLinksPageProps {
  billId: string;
}

interface PaymentLinkItem {
  participant: Participant;
  owed: Owed;
  paymentUrl?: string;
  qrCode?: string;
  loading: boolean;
  smsSent: boolean;
  error?: string;
}

export const PaymentLinksPage = ({ billId }: PaymentLinksPageProps) => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [bill, setBill] = useState<Bill | null>(null);
  const [paymentLinks, setPaymentLinks] = useState<PaymentLinkItem[]>([]);
  const [receivingWallet, setReceivingWallet] = useState('');
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [sendingAll, setSendingAll] = useState(false);
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);
  const [copiedAll, setCopiedAll] = useState(false);
  const [globalError, setGlobalError] = useState('');

  useEffect(() => {
    console.log('PaymentLinksPage mounted for bill:', billId);
    loadData();
  }, [billId]);

  const loadData = async () => {
    try {
      console.log('Loading data for bill:', billId);

      const { data: billData, error: billError } = await supabase
        .from('bills')
        .select('*')
        .eq('id', billId)
        .single();

      if (billError) {
        console.error('Error loading bill:', billError);
        setGlobalError('Failed to load bill');
        setLoading(false);
        return;
      }

      console.log('Bill loaded:', billData);
      setBill(billData);

      console.log('Loading profile for user:', user?.id);
      const { data: profileData, error: profileError } = await supabase
        .from('profiles')
        .select('receiving_wallet')
        .eq('id', user?.id)
        .maybeSingle();

      if (profileError) {
        console.error('Error loading profile:', profileError);
      }

      console.log('Profile data:', profileData);

      if (profileData?.receiving_wallet) {
        setReceivingWallet(profileData.receiving_wallet);
        console.log('Receiving wallet set to:', profileData.receiving_wallet);
      } else {
        console.log('No receiving wallet found in profile');
      }

      console.log('Loading owed data for bill:', billId);
      const { data: owedData, error: owedError } = await supabase
        .from('owed')
        .select('*')
        .eq('bill_id', billId);

      if (owedError) {
        console.error('Error loading owed data:', owedError);
        setGlobalError('Failed to load participants');
        setLoading(false);
        return;
      }

      console.log('Owed data loaded:', owedData);

      if (!owedData || owedData.length === 0) {
        console.log('No participants found');
        setLoading(false);
        return;
      }

      const participantIds = owedData.map((o) => o.participant_id);
      console.log('Loading participants:', participantIds);

      const { data: participantsData, error: participantsError } = await supabase
        .from('participants')
        .select('*')
        .in('id', participantIds);

      if (participantsError) {
        console.error('Error loading participants:', participantsError);
        setGlobalError('Failed to load participant details');
        setLoading(false);
        return;
      }

      console.log('Participants loaded:', participantsData);

      const items: PaymentLinkItem[] = owedData.map((owed) => {
        const participant = participantsData.find((p) => p.id === owed.participant_id);
        return {
          participant: participant!,
          owed,
          loading: false,
          smsSent: false,
        };
      });

      console.log('Payment link items created:', items);
      setPaymentLinks(items);

      console.log('Checking for existing payment links...');
      const { data: existingLinks } = await supabase
        .from('payment_links')
        .select('*')
        .eq('bill_id', billId);

      if (existingLinks && existingLinks.length > 0) {
        console.log('Found existing payment links:', existingLinks);

        const updatedItems = items.map((item) => {
          const existing = existingLinks.find(
            (link) => link.participant_id === item.participant.id
          );
          if (existing) {
            const paymentUrl = `${window.location.origin}/pay/${existing.token}`;
            console.log('Using existing link for', item.participant.name, ':', paymentUrl);
            return {
              ...item,
              paymentUrl,
            };
          }
          return item;
        });

        setPaymentLinks(updatedItems);

        console.log('\n' + '='.repeat(80));
        console.log('📋 EXISTING PAYMENT LINKS LOADED');
        console.log('='.repeat(80));

        const existingTokens = new Set<string>();
        updatedItems.forEach((item, index) => {
          if (item.paymentUrl) {
            const token = item.paymentUrl.split('/pay/')[1];
            existingTokens.add(token);
            console.log(`${index + 1}. ${item.participant.name.padEnd(20)} | $${formatUSDC(item.owed.amount_cents).padEnd(10)} | Token: ${token}`);
          }
        });

        const linksCount = updatedItems.filter(i => i.paymentUrl).length;
        console.log('='.repeat(80));
        console.log(`✅ Total participants: ${updatedItems.length}`);
        console.log(`✅ Links loaded: ${linksCount}`);
        console.log(`✅ Unique tokens: ${existingTokens.size}`);
        console.log(`${existingTokens.size === linksCount ? '✅ All existing tokens are unique!' : '❌ Duplicate tokens detected!'}`);
        console.log('='.repeat(80) + '\n');

        for (const item of updatedItems) {
          if (item.paymentUrl) {
            try {
              const qrCode = await generateQRCode(item.paymentUrl);
              setPaymentLinks((prev) =>
                prev.map((p) =>
                  p.participant.id === item.participant.id ? { ...p, qrCode } : p
                )
              );
            } catch (error) {
              console.error('Error generating QR code:', error);
            }
          }
        }
      }

      setLoading(false);
    } catch (error) {
      console.error('Unexpected error in loadData:', error);
      setGlobalError('An unexpected error occurred');
      setLoading(false);
    }
  };

  const handleGenerateLinks = async () => {
    if (!receivingWallet) {
      alert('Please set up your receiving wallet in Settings first');
      navigate('/settings');
      return;
    }

    console.log('Starting payment link generation...');
    setGenerating(true);
    setGlobalError('');

    const updatedLinks = [...paymentLinks];

    for (let i = 0; i < updatedLinks.length; i++) {
      const item = updatedLinks[i];

      if (item.paymentUrl) {
        console.log('Skipping', item.participant.name, '- already has link');
        continue;
      }

      console.log(`\n🔄 Generating link for: ${item.participant.name} (ID: ${item.participant.id})`);
      console.log(`   Amount: $${formatUSDC(item.owed.amount_cents)}`);
      item.loading = true;
      setPaymentLinks([...updatedLinks]);

      try {
        const { paymentUrl, token } = await generatePaymentLink({
          billId,
          participantId: item.participant.id,
          amountCents: item.owed.amount_cents,
          recipientWallet: receivingWallet,
        });

        console.log(`✅ ${item.participant.name} → Token: ${token} → URL: ${paymentUrl}`);

        const qrCode = await generateQRCode(paymentUrl);
        console.log('Generated QR code for', item.participant.name);

        item.paymentUrl = paymentUrl;
        item.qrCode = qrCode;
        item.loading = false;
        item.error = undefined;
      } catch (error: any) {
        console.error('Error generating link for', item.participant.name, ':', error);
        item.loading = false;
        item.error = error.message || 'Failed to generate link';
      }

      setPaymentLinks([...updatedLinks]);
    }

    console.log('\n' + '='.repeat(80));
    console.log('📋 FINAL VERIFICATION: All Payment Links');
    console.log('='.repeat(80));

    const allTokens = new Set<string>();
    updatedLinks.forEach((item, index) => {
      if (item.paymentUrl) {
        const token = item.paymentUrl.split('/pay/')[1];
        allTokens.add(token);
        console.log(`${index + 1}. ${item.participant.name.padEnd(20)} | $${formatUSDC(item.owed.amount_cents).padEnd(10)} | Token: ${token}`);
      }
    });

    console.log('='.repeat(80));
    console.log(`✅ Total participants: ${updatedLinks.length}`);
    console.log(`✅ Unique tokens: ${allTokens.size}`);
    console.log(`${allTokens.size === updatedLinks.length ? '✅ SUCCESS: All tokens are unique!' : '❌ ERROR: Duplicate tokens found!'}`);
    console.log('='.repeat(80) + '\n');

    setGenerating(false);
  };

  const createSMSMessage = (name: string, amount: number, link: string) => {
    return `Hi ${name}! Your share for ${bill?.title} is $${formatUSDC(amount)}. Pay here: ${link}`;
  };

  const handleSendSMS = (item: PaymentLinkItem, index: number) => {
    if (!item.paymentUrl) return;
    if (!item.participant.phone_number) return;

    const message = createSMSMessage(
      item.participant.name,
      item.owed.amount_cents,
      item.paymentUrl
    );

    const encodedMessage = encodeURIComponent(message);
    const smsUrl = `sms:${item.participant.phone_number}?body=${encodedMessage}`;

    console.log('Opening SMS:', smsUrl);
    window.location.href = smsUrl;

    const updatedLinks = [...paymentLinks];
    updatedLinks[index].smsSent = true;
    setPaymentLinks(updatedLinks);

    setTimeout(() => {
      const resetLinks = [...paymentLinks];
      if (resetLinks[index]) {
        resetLinks[index].smsSent = false;
        setPaymentLinks(resetLinks);
      }
    }, 3000);
  };

  const handleSendAllSMS = async () => {
    setSendingAll(true);

    const participantsWithPhones = paymentLinks.filter(
      (item) => item.participant.phone_number && item.paymentUrl
    );

    if (participantsWithPhones.length === 0) {
      alert('No participants with phone numbers found');
      setSendingAll(false);
      return;
    }

    for (let i = 0; i < participantsWithPhones.length; i++) {
      const item = participantsWithPhones[i];
      const index = paymentLinks.indexOf(item);

      handleSendSMS(item, index);

      await new Promise((resolve) => setTimeout(resolve, 1000));
    }

    setSendingAll(false);
  };

  const handleCopyLink = (url: string, index: number) => {
    navigator.clipboard.writeText(url);
    setCopiedIndex(index);
    setTimeout(() => setCopiedIndex(null), 2000);
  };

  const handleCopyMessageAndPhone = (item: PaymentLinkItem) => {
    if (!item.paymentUrl || !item.participant.phone_number) return;

    const message = createSMSMessage(
      item.participant.name,
      item.owed.amount_cents,
      item.paymentUrl
    );

    const copyText = `Phone: ${item.participant.phone_number}\nMessage: ${message}`;
    navigator.clipboard.writeText(copyText);

    alert('Copied phone number and message to clipboard!');
  };

  const handleCopyAllLinks = () => {
    if (!bill) return;

    const messages = paymentLinks
      .filter((item) => item.paymentUrl)
      .map((item) =>
        createSMSMessage(item.participant.name, item.owed.amount_cents, item.paymentUrl!)
      )
      .join('\n\n');

    navigator.clipboard.writeText(messages);
    setCopiedAll(true);
    setTimeout(() => setCopiedAll(false), 2000);
  };

  const handleShare = async (item: PaymentLinkItem) => {
    if (!item.paymentUrl) return;

    const message = createSMSMessage(
      item.participant.name,
      item.owed.amount_cents,
      item.paymentUrl
    );

    if (navigator.share) {
      try {
        await navigator.share({
          title: `Payment for ${bill?.title}`,
          text: message,
        });
      } catch (error) {
        console.log('Share cancelled or failed:', error);
      }
    } else {
      handleCopyLink(item.paymentUrl, paymentLinks.indexOf(item));
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-emerald-500"></div>
      </div>
    );
  }

  const hasLinks = paymentLinks.some((item) => item.paymentUrl);
  const participantsWithPhones = paymentLinks.filter((item) => item.participant.phone_number);

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 py-8 px-4">
      <div className="max-w-4xl mx-auto">
        <button
          onClick={() => navigate(`/bill/${billId}`)}
          className="flex items-center gap-2 text-slate-300 hover:text-white mb-6 transition-colors"
        >
          <ArrowLeft className="w-5 h-5" />
          Back to Bill
        </button>

        <div className="bg-slate-800 rounded-xl shadow-xl border border-slate-700 overflow-hidden">
          <div className="bg-gradient-to-r from-emerald-500 to-teal-600 p-6">
            <h1 className="text-2xl font-bold text-white flex items-center gap-3">
              <LinkIcon className="w-7 h-7" />
              Payment Links
            </h1>
            {bill && <p className="text-emerald-50 mt-1">{bill.title}</p>}
          </div>

          <div className="p-6">
            {globalError && (
              <div className="bg-red-900/20 border border-red-800 rounded-lg p-4 mb-6 flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-red-400 flex-shrink-0 mt-0.5" />
                <div>
                  <p className="text-red-200 font-medium">{globalError}</p>
                </div>
              </div>
            )}

            {!receivingWallet && (
              <div className="bg-red-900/20 border border-red-800 rounded-lg p-4 mb-6 flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-red-400 flex-shrink-0 mt-0.5" />
                <div>
                  <p className="text-red-200 font-medium mb-1">No receiving wallet set up</p>
                  <p className="text-red-300 text-sm mb-3">
                    You need to set up your Solana wallet address before generating payment links.
                  </p>
                  <button
                    onClick={() => navigate('/settings')}
                    className="text-sm px-4 py-2 bg-red-800 hover:bg-red-700 text-white rounded-lg transition-colors"
                  >
                    Go to Settings
                  </button>
                </div>
              </div>
            )}

            {receivingWallet && !hasLinks && (
              <div className="bg-blue-900/20 border border-blue-800 rounded-lg p-4 mb-6">
                <p className="text-blue-200 text-sm">
                  Click "Generate Payment Links" to create shareable payment links for each
                  participant.
                </p>
              </div>
            )}

            {receivingWallet && (
              <div className="mb-6">
                <div className="flex items-center justify-between flex-wrap gap-3">
                  <h2 className="text-lg font-semibold text-slate-200">Participants</h2>
                  <div className="flex items-center gap-2">
                    {!hasLinks && (
                      <button
                        onClick={handleGenerateLinks}
                        disabled={generating}
                        className="px-6 py-2.5 bg-gradient-to-r from-emerald-500 to-teal-600 text-white font-semibold rounded-lg hover:from-emerald-600 hover:to-teal-700 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        {generating ? 'Generating...' : 'Generate Payment Links'}
                      </button>
                    )}
                    {hasLinks && participantsWithPhones.length > 0 && (
                      <button
                        onClick={handleSendAllSMS}
                        disabled={sendingAll}
                        className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-medium rounded-lg transition-colors disabled:opacity-50"
                      >
                        <MessageCircle className="w-4 h-4" />
                        {sendingAll ? 'Sending...' : 'Send All SMS'}
                      </button>
                    )}
                    {hasLinks && (
                      <button
                        onClick={handleCopyAllLinks}
                        className="flex items-center gap-2 px-4 py-2 bg-slate-700 hover:bg-slate-600 text-slate-200 font-medium rounded-lg transition-colors"
                      >
                        {copiedAll ? (
                          <>
                            <CheckCircle className="w-4 h-4" />
                            Copied!
                          </>
                        ) : (
                          <>
                            <Copy className="w-4 h-4" />
                            Copy All
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}

            <div className="space-y-4">
              {paymentLinks.map((item, index) => (
                <div
                  key={item.participant.id}
                  className="bg-slate-900 border border-slate-700 rounded-lg p-5"
                >
                  <div className="flex items-start justify-between mb-4">
                    <div className="flex-1">
                      <div className="font-semibold text-slate-100 text-lg">
                        {item.participant.name}
                      </div>
                      <div className="text-emerald-400 font-medium mt-1">
                        ${formatUSDC(item.owed.amount_cents)} USDC
                      </div>
                      {item.participant.phone_number && (
                        <div className="text-slate-400 text-sm mt-1">
                          📱 {item.participant.phone_number}
                        </div>
                      )}
                    </div>
                    {item.owed.status === 'paid' && (
                      <span className="flex items-center gap-1.5 text-sm text-emerald-400 font-medium bg-emerald-900/30 px-3 py-1.5 rounded-full">
                        <CheckCircle className="w-4 h-4" />
                        Paid
                      </span>
                    )}
                  </div>

                  {item.loading && (
                    <div className="flex items-center gap-2 text-sm text-slate-400">
                      <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-emerald-500"></div>
                      Generating link...
                    </div>
                  )}

                  {item.error && (
                    <div className="text-sm text-red-400 bg-red-900/20 border border-red-800 rounded-lg p-3">
                      {item.error}
                    </div>
                  )}

                  {item.paymentUrl && (
                    <div className="space-y-3">
                      {item.participant.phone_number ? (
                        <div className="flex gap-2">
                          <button
                            onClick={() => handleSendSMS(item, index)}
                            className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-medium rounded-lg transition-colors"
                          >
                            {item.smsSent ? (
                              <>
                                <CheckCircle className="w-4 h-4" />
                                SMS Sent ✅
                              </>
                            ) : (
                              <>
                                <Send className="w-4 h-4" />
                                Send SMS
                              </>
                            )}
                          </button>
                          <button
                            onClick={() => handleCopyMessageAndPhone(item)}
                            className="px-4 py-2 bg-slate-700 border border-slate-600 rounded-lg hover:bg-slate-600 transition-colors"
                            title="Copy message & phone"
                          >
                            <Copy className="w-5 h-5 text-slate-300" />
                          </button>
                        </div>
                      ) : (
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={item.paymentUrl}
                            readOnly
                            className="flex-1 px-3 py-2.5 bg-slate-800 border border-slate-600 rounded-lg text-sm font-mono text-slate-300 focus:outline-none"
                          />
                          <button
                            onClick={() => handleCopyLink(item.paymentUrl!, index)}
                            className="px-4 py-2 bg-slate-700 border border-slate-600 rounded-lg hover:bg-slate-600 transition-colors"
                            title="Copy link"
                          >
                            {copiedIndex === index ? (
                              <CheckCircle className="w-5 h-5 text-emerald-400" />
                            ) : (
                              <Copy className="w-5 h-5 text-slate-300" />
                            )}
                          </button>
                          <button
                            onClick={() => handleShare(item)}
                            className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg transition-colors"
                            title="Share"
                          >
                            <Send className="w-5 h-5" />
                          </button>
                        </div>
                      )}

                      <details className="group">
                        <summary className="cursor-pointer text-sm text-slate-400 hover:text-slate-300 font-medium flex items-center gap-2 py-2">
                          <LinkIcon className="w-4 h-4" />
                          Show payment link & QR code
                        </summary>
                        <div className="mt-3 space-y-3">
                          <div className="flex gap-2">
                            <input
                              type="text"
                              value={item.paymentUrl}
                              readOnly
                              className="flex-1 px-3 py-2 bg-slate-800 border border-slate-600 rounded-lg text-xs font-mono text-slate-300 focus:outline-none"
                            />
                            <button
                              onClick={() => handleCopyLink(item.paymentUrl!, index)}
                              className="px-3 py-2 bg-slate-700 border border-slate-600 rounded-lg hover:bg-slate-600 transition-colors"
                            >
                              <Copy className="w-4 h-4 text-slate-300" />
                            </button>
                          </div>

                          {item.qrCode && (
                            <div className="flex justify-center bg-white p-4 rounded-lg">
                              <img
                                src={item.qrCode}
                                alt="Payment QR Code"
                                className="rounded-lg"
                              />
                            </div>
                          )}
                        </div>
                      </details>
                    </div>
                  )}
                </div>
              ))}
            </div>

            {hasLinks && (
              <div className="mt-6 bg-emerald-900/20 border border-emerald-800 rounded-lg p-4">
                <p className="text-emerald-200 text-sm">
                  <span className="font-medium">Payment links generated!</span> Share these links
                  with participants via SMS or other methods.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
