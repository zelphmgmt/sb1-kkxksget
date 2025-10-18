import { useState, useEffect } from 'react';
import { ArrowLeft, Wallet, Copy, CheckCircle, Save } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../lib/supabase';
import { useNavigate } from './useNavigate';

export const Settings = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [receivingWallet, setReceivingWallet] = useState('');
  const [savedWallet, setSavedWallet] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  useEffect(() => {
    loadProfile();
  }, [user]);

  const loadProfile = async () => {
    if (!user) return;

    console.log('Loading profile for user:', user.id);

    const { data, error } = await supabase
      .from('profiles')
      .select('receiving_wallet')
      .eq('id', user.id)
      .maybeSingle();

    if (error) {
      console.error('Error loading profile:', error);
    }

    console.log('Profile data loaded:', data);

    if (data) {
      setReceivingWallet(data.receiving_wallet || '');
      setSavedWallet(data.receiving_wallet || '');
      console.log('Set receiving wallet to:', data.receiving_wallet);
    } else {
      console.log('No profile found, will create on save');
    }

    setLoading(false);
  };

  const validateWallet = (wallet: string): boolean => {
    if (!wallet || wallet.trim().length === 0) return true;

    const trimmed = wallet.trim();

    if (trimmed.length < 32 || trimmed.length > 44) {
      setError('Wallet address should be 32-44 characters');
      return false;
    }

    const base58Regex = /^[1-9A-HJ-NP-Za-km-z]+$/;
    if (!base58Regex.test(trimmed)) {
      setError('Invalid wallet address format (must be base58)');
      return false;
    }

    setError('');
    return true;
  };

  const handleSave = async () => {
    if (!user) return;

    const trimmed = receivingWallet.trim();

    if (!validateWallet(trimmed)) {
      return;
    }

    setSaving(true);

    const { data: existing } = await supabase
      .from('profiles')
      .select('id')
      .eq('id', user.id)
      .maybeSingle();

    let result;
    if (existing) {
      result = await supabase
        .from('profiles')
        .update({
          receiving_wallet: trimmed || null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', user.id);
    } else {
      result = await supabase.from('profiles').insert({
        id: user.id,
        receiving_wallet: trimmed || null,
      });
    }

    if (result.error) {
      setError('Failed to save wallet address');
      console.error('Save error:', result.error);
      setSuccessMessage('');
    } else {
      console.log('Successfully saved wallet address:', trimmed);
      setSavedWallet(trimmed);
      setError('');
      setSuccessMessage('Wallet address saved successfully!');
      setTimeout(() => setSuccessMessage(''), 3000);
    }

    setSaving(false);
  };

  const handleCopy = () => {
    if (savedWallet) {
      navigator.clipboard.writeText(savedWallet);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-emerald-500"></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 py-8 px-4">
      <div className="max-w-3xl mx-auto">
        <button
          onClick={() => navigate('/')}
          className="flex items-center gap-2 text-slate-300 hover:text-white mb-6 transition-colors"
        >
          <ArrowLeft className="w-5 h-5" />
          Back to Dashboard
        </button>

        <div className="bg-slate-800 rounded-xl shadow-xl border border-slate-700 overflow-hidden">
          <div className="bg-gradient-to-r from-emerald-500 to-teal-600 p-6">
            <h1 className="text-2xl font-bold text-white flex items-center gap-3">
              <Wallet className="w-7 h-7" />
              Settings
            </h1>
            <p className="text-emerald-50 mt-1">Manage your payment preferences</p>
          </div>

          <div className="p-6 space-y-6">
            <div>
              <label className="block text-sm font-semibold text-slate-200 mb-2">
                Your Solana Wallet Address
              </label>
              <p className="text-sm text-slate-400 mb-3">
                This is where you'll receive USDC payments when people pay their share of bills.
              </p>

              <div className="space-y-3">
                <input
                  type="text"
                  value={receivingWallet}
                  onChange={(e) => {
                    setReceivingWallet(e.target.value);
                    setError('');
                  }}
                  onBlur={(e) => validateWallet(e.target.value)}
                  placeholder="Enter your Solana wallet address (32-44 characters)"
                  className="w-full px-4 py-3 bg-slate-900 border border-slate-700 rounded-lg text-slate-100 font-mono text-sm focus:ring-2 focus:ring-emerald-500 focus:border-transparent placeholder-slate-500"
                />

                {error && (
                  <div className="text-sm text-red-400 bg-red-900/20 border border-red-800 rounded-lg p-3">
                    {error}
                  </div>
                )}

                {successMessage && (
                  <div className="text-sm text-emerald-400 bg-emerald-900/20 border border-emerald-800 rounded-lg p-3 flex items-center gap-2">
                    <CheckCircle className="w-4 h-4" />
                    {successMessage}
                  </div>
                )}

                <button
                  onClick={handleSave}
                  disabled={saving || receivingWallet === savedWallet}
                  className="flex items-center gap-2 px-6 py-3 bg-gradient-to-r from-emerald-500 to-teal-600 text-white font-semibold rounded-lg hover:from-emerald-600 hover:to-teal-700 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <Save className="w-4 h-4" />
                  {saving ? 'Saving...' : 'Save Wallet Address'}
                </button>
              </div>
            </div>

            {savedWallet && (
              <div className="border-t border-slate-700 pt-6">
                <label className="block text-sm font-semibold text-slate-200 mb-3">
                  Saved Wallet Address
                </label>
                <div className="bg-slate-900 border border-slate-700 rounded-lg p-4">
                  <div className="flex items-center justify-between gap-4">
                    <div className="flex-1 font-mono text-sm text-slate-300 break-all">
                      {savedWallet}
                    </div>
                    <button
                      onClick={handleCopy}
                      className="flex-shrink-0 p-2 bg-slate-800 border border-slate-700 rounded-lg hover:bg-slate-700 transition-colors"
                      title="Copy address"
                    >
                      {copied ? (
                        <CheckCircle className="w-5 h-5 text-emerald-500" />
                      ) : (
                        <Copy className="w-5 h-5 text-slate-400" />
                      )}
                    </button>
                  </div>
                </div>
              </div>
            )}

            <div className="bg-blue-900/20 border border-blue-800 rounded-lg p-4">
              <h3 className="text-sm font-semibold text-blue-300 mb-2">
                How to find your wallet address:
              </h3>
              <ul className="text-sm text-blue-200 space-y-1">
                <li>• Open Phantom or your Solana wallet</li>
                <li>• Tap your wallet name at the top</li>
                <li>• Copy your wallet address</li>
                <li>• Paste it here</li>
              </ul>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
