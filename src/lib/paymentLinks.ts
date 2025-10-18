import { nanoid } from 'nanoid';
import QRCode from 'qrcode';
import { supabase } from './supabase';

export interface PaymentLinkData {
  id: string;
  token: string;
  billId: string;
  participantId: string;
  amountCents: number;
  recipientWallet: string;
  status: 'pending' | 'paid' | 'expired';
  createdAt: string;
  expiresAt: string;
  paidAt?: string;
}

export const generatePaymentLink = async (params: {
  billId: string;
  participantId: string;
  amountCents: number;
  recipientWallet: string;
}): Promise<{ token: string; paymentUrl: string }> => {
  console.log('🔗 Generating payment link for participant:', params.participantId);

  const { data: existing, error: fetchError } = await supabase
    .from('payment_links')
    .select('token')
    .eq('bill_id', params.billId)
    .eq('participant_id', params.participantId)
    .maybeSingle();

  if (fetchError) {
    console.error('Error checking for existing payment link:', fetchError);
    throw new Error('Failed to check existing payment link: ' + fetchError.message);
  }

  let token: string;

  if (existing) {
    console.log('✅ Found existing payment link for participant', params.participantId, '→ Token:', existing.token);
    token = existing.token;
  } else {
    token = nanoid(8);
    console.log('✨ Creating NEW unique token for participant', params.participantId, '→ Token:', token);

    const feeBps = Number(import.meta.env.VITE_FEE_BPS) || 200;
    const feeCents = Math.round((params.amountCents * feeBps) / 10000);
    const totalCents = params.amountCents + feeCents;

    console.log('Fee calculation:', {
      amountCents: params.amountCents,
      feeBps,
      feeCents,
      totalCents,
    });

    const { error } = await supabase.from('payment_links').insert({
      token,
      bill_id: params.billId,
      participant_id: params.participantId,
      amount_cents: params.amountCents,
      recipient_wallet: params.recipientWallet,
      fee_bps: feeBps,
      fee_cents: feeCents,
      total_cents: totalCents,
      status: 'pending',
    });

    if (error) {
      console.error('Failed to insert payment link:', error);
      throw new Error('Failed to create payment link: ' + error.message);
    }
  }

  const paymentUrl = `${window.location.origin}/pay/${token}`;
  console.log('🎯 Payment URL for participant', params.participantId, ':', paymentUrl);

  return { token, paymentUrl };
};

export const generateQRCode = async (data: string): Promise<string> => {
  try {
    return await QRCode.toDataURL(data, {
      width: 300,
      margin: 2,
      color: {
        dark: '#000000',
        light: '#FFFFFF',
      },
    });
  } catch (error) {
    console.error('Failed to generate QR code:', error);
    throw error;
  }
};

export const getPaymentLinkByToken = async (
  token: string
): Promise<PaymentLinkData | null> => {
  const { data, error } = await supabase
    .from('payment_links')
    .select('*')
    .eq('token', token)
    .maybeSingle();

  if (error) {
    console.error('Failed to fetch payment link:', error);
    return null;
  }

  if (!data) return null;

  return {
    id: data.id,
    token: data.token,
    billId: data.bill_id,
    participantId: data.participant_id,
    amountCents: data.amount_cents,
    recipientWallet: data.recipient_wallet,
    status: data.status,
    createdAt: data.created_at,
    expiresAt: data.expires_at,
    paidAt: data.paid_at,
  };
};

export const markPaymentAsPaid = async (token: string): Promise<boolean> => {
  const { error } = await supabase
    .from('payment_links')
    .update({
      status: 'paid',
      paid_at: new Date().toISOString(),
    })
    .eq('token', token)
    .eq('status', 'pending');

  if (error) {
    console.error('Failed to mark payment as paid:', error);
    return false;
  }

  const paymentLink = await getPaymentLinkByToken(token);
  if (paymentLink) {
    await supabase
      .from('owed')
      .update({ status: 'paid' })
      .eq('bill_id', paymentLink.billId)
      .eq('participant_id', paymentLink.participantId);
  }

  return true;
};
