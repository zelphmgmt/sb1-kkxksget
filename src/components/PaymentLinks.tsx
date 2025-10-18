import { useEffect, useState } from 'react';
import { Copy, CheckCircle, ExternalLink, Link as LinkIcon, QrCode } from 'lucide-react';
import { formatUSDC } from '../lib/solana';
import { generatePaymentLink, generateQRCode } from '../lib/paymentLinks';
import { supabase } from '../lib/supabase';
import type { Database } from '../lib/database.types';

type Participant = Database['public']['Tables']['participants']['Row'];
type Owed = Database['public']['Tables']['owed']['Row'];

interface PaymentLinksProps {
  billId: string;
  recipientWallet: string;
}

interface PaymentLinkItem {
  participant: Participant;
  owed: Owed;
  paymentUrl?: string;
  qrCode?: string;
  loading: boolean;
  error?: string;
}

export const PaymentLinks = ({ billId, recipientWallet }: PaymentLinksProps) => {
  const [paymentLinks, setPaymentLinks] = useState<PaymentLinkItem[]>([]);
  const [generating, setGenerating] = useState(false);
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);

  useEffect(() => {
    loadParticipantsAndOwed();
  }, [billId]);

  const loadParticipantsAndOwed = async () => {
    const { data: owedData } = await supabase
      .from('owed')
      .select('*')
      .eq('bill_id', billId)
      .eq('status', 'pending');

    if (!owedData) return;

    const participantIds = owedData.map((o) => o.participant_id);

    const { data: participantsData } = await supabase
      .from('participants')
      .select('*')
      .in('id', participantIds);

    if (!participantsData) return;

    const items: PaymentLinkItem[] = owedData.map((owed) => {
      const participant = participantsData.find((p) => p.id === owed.participant_id);
      return {
        participant: participant!,
        owed,
        loading: false,
      };
    });

    setPaymentLinks(items);
  };

  const handleGenerateLinks = async () => {
    if (!recipientWallet) {
      alert('Please set a recipient wallet address first');
      return;
    }

    setGenerating(true);

    const updatedLinks = [...paymentLinks];

    for (let i = 0; i < updatedLinks.length; i++) {
      const item = updatedLinks[i];
      item.loading = true;
      setPaymentLinks([...updatedLinks]);

      try {
        const { paymentUrl } = await generatePaymentLink({
          billId,
          participantId: item.participant.id,
          amountCents: item.owed.amount_cents,
          recipientWallet,
        });

        const qrCode = await generateQRCode(paymentUrl);

        item.paymentUrl = paymentUrl;
        item.qrCode = qrCode;
        item.loading = false;
        item.error = undefined;
      } catch (error: any) {
        item.loading = false;
        item.error = error.message;
      }

      setPaymentLinks([...updatedLinks]);
    }

    setGenerating(false);
  };

  const handleCopyLink = (url: string, index: number) => {
    navigator.clipboard.writeText(url);
    setCopiedIndex(index);
    setTimeout(() => setCopiedIndex(null), 2000);
  };

  if (paymentLinks.length === 0) {
    return null;
  }

  const hasLinks = paymentLinks.some((item) => item.paymentUrl);

  return (
    <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-6">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <LinkIcon className="w-5 h-5" />
            Payment Links
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            Generate and share payment links for each participant
          </p>
        </div>
        {!hasLinks && (
          <button
            onClick={handleGenerateLinks}
            disabled={generating}
            className="px-4 py-2 bg-gradient-to-r from-emerald-500 to-teal-600 text-white font-semibold rounded-lg hover:from-emerald-600 hover:to-teal-700 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {generating ? 'Generating...' : 'Generate Links'}
          </button>
        )}
      </div>

      {!hasLinks && !generating && (
        <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 mb-4">
          <p className="text-sm text-blue-800">
            Click "Generate Links" to create payment links for each participant. They can use
            these links to pay their share.
          </p>
        </div>
      )}

      <div className="space-y-4">
        {paymentLinks.map((item, index) => (
          <div
            key={item.participant.id}
            className="border border-slate-200 rounded-lg p-4 hover:border-slate-300 transition-colors"
          >
            <div className="flex items-start justify-between mb-3">
              <div className="flex-1">
                <div className="font-semibold text-slate-900">{item.participant.name}</div>
                <div className="text-sm text-slate-600">
                  Amount: ${formatUSDC(item.owed.amount_cents)}
                </div>
              </div>
              {item.owed.status === 'paid' && (
                <span className="flex items-center gap-1 text-sm text-emerald-600 font-medium">
                  <CheckCircle className="w-4 h-4" />
                  Paid
                </span>
              )}
            </div>

            {item.loading && (
              <div className="flex items-center gap-2 text-sm text-slate-600">
                <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-emerald-600"></div>
                Generating link...
              </div>
            )}

            {item.error && (
              <div className="text-sm text-red-600 bg-red-50 rounded p-2">{item.error}</div>
            )}

            {item.paymentUrl && (
              <div className="space-y-3">
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={item.paymentUrl}
                    readOnly
                    className="flex-1 px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-sm font-mono"
                  />
                  <button
                    onClick={() => handleCopyLink(item.paymentUrl!, index)}
                    className="px-4 py-2 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors"
                  >
                    {copiedIndex === index ? (
                      <CheckCircle className="w-4 h-4 text-emerald-600" />
                    ) : (
                      <Copy className="w-4 h-4 text-slate-600" />
                    )}
                  </button>
                  <a
                    href={item.paymentUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-4 py-2 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors"
                  >
                    <ExternalLink className="w-4 h-4 text-slate-600" />
                  </a>
                </div>

                {item.qrCode && (
                  <details className="group">
                    <summary className="cursor-pointer text-sm text-emerald-600 hover:text-emerald-700 font-medium flex items-center gap-2">
                      <QrCode className="w-4 h-4" />
                      Show QR Code
                    </summary>
                    <div className="mt-3 flex justify-center">
                      <img
                        src={item.qrCode}
                        alt="Payment QR Code"
                        className="rounded-lg border-2 border-slate-200"
                      />
                    </div>
                  </details>
                )}
              </div>
            )}
          </div>
        ))}
      </div>

      {hasLinks && (
        <div className="mt-4 bg-emerald-50 border border-emerald-200 rounded-lg p-4">
          <p className="text-sm text-emerald-800">
            <span className="font-medium">Payment links generated!</span> Share these links with
            participants so they can pay their share.
          </p>
        </div>
      )}
    </div>
  );
};
