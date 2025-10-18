import { useEffect, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../lib/supabase';
import { Plus, Receipt, LogOut, DollarSign, Clock, CheckCircle, Settings as SettingsIcon } from 'lucide-react';
import { formatUSDC } from '../lib/solana';
import { useNavigate } from './useNavigate';
import type { Database } from '../lib/database.types';

type Bill = Database['public']['Tables']['bills']['Row'];

export const Dashboard = () => {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const [bills, setBills] = useState<Bill[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) return;

    const fetchBills = async () => {
      const { data, error } = await supabase
        .from('bills')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false });

      if (error) {
        console.error('Error fetching bills:', error);
      } else {
        setBills(data || []);
      }
      setLoading(false);
    };

    fetchBills();

    const channel = supabase
      .channel('bills-changes')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'bills',
          filter: `user_id=eq.${user.id}`,
        },
        () => {
          fetchBills();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user]);

  const getStatusBadge = (status: string) => {
    const styles = {
      draft: 'bg-slate-100 text-slate-700',
      pending: 'bg-amber-100 text-amber-700',
      paid: 'bg-emerald-100 text-emerald-700',
    };

    const icons = {
      draft: Clock,
      pending: DollarSign,
      paid: CheckCircle,
    };

    const Icon = icons[status as keyof typeof icons] || Clock;
    const style = styles[status as keyof typeof styles] || styles.draft;

    return (
      <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold ${style}`}>
        <Icon className="w-3.5 h-3.5" />
        {status.charAt(0).toUpperCase() + status.slice(1)}
      </span>
    );
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-slate-100">
      <nav className="bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center h-16">
            <div className="flex items-center gap-3">
              <div className="bg-gradient-to-r from-emerald-500 to-teal-600 p-2 rounded-lg">
                <Receipt className="w-6 h-6 text-white" />
              </div>
              <h1 className="text-2xl font-bold text-slate-900">SplitFi</h1>
            </div>

            <div className="flex items-center gap-3">
              <button
                onClick={() => navigate('/settings')}
                className="flex items-center gap-2 px-4 py-2 text-slate-700 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
              >
                <SettingsIcon className="w-4 h-4" />
                Settings
              </button>
              <button
                onClick={signOut}
                className="flex items-center gap-2 px-4 py-2 text-slate-700 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
              >
                <LogOut className="w-4 h-4" />
                Sign Out
              </button>
            </div>
          </div>
        </div>
      </nav>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="flex justify-between items-center mb-8">
          <div>
            <h2 className="text-3xl font-bold text-slate-900">Your Bills</h2>
            <p className="text-slate-600 mt-1">Manage and split bills with friends</p>
          </div>

          <button
            onClick={() => window.location.href = '/create'}
            className="flex items-center gap-2 px-6 py-3 bg-gradient-to-r from-emerald-500 to-teal-600 text-white font-semibold rounded-lg hover:from-emerald-600 hover:to-teal-700 transition-all shadow-lg"
          >
            <Plus className="w-5 h-5" />
            New Bill
          </button>
        </div>

        {loading ? (
          <div className="flex justify-center items-center h-64">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-emerald-600"></div>
          </div>
        ) : bills.length === 0 ? (
          <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-12 text-center">
            <div className="bg-slate-100 w-20 h-20 rounded-full flex items-center justify-center mx-auto mb-4">
              <Receipt className="w-10 h-10 text-slate-400" />
            </div>
            <h3 className="text-xl font-semibold text-slate-900 mb-2">No bills yet</h3>
            <p className="text-slate-600 mb-6">Create your first bill to start splitting expenses</p>
            <button
              onClick={() => window.location.href = '/create'}
              className="inline-flex items-center gap-2 px-6 py-3 bg-gradient-to-r from-emerald-500 to-teal-600 text-white font-semibold rounded-lg hover:from-emerald-600 hover:to-teal-700 transition-all"
            >
              <Plus className="w-5 h-5" />
              Create First Bill
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {bills.map((bill) => (
              <div
                key={bill.id}
                className="bg-white rounded-xl shadow-sm border border-slate-200 p-6 hover:shadow-md transition-all cursor-pointer"
                onClick={() => window.location.href = `/bill/${bill.id}`}
              >
                <div className="flex justify-between items-start mb-4">
                  <div className="flex-1">
                    <h3 className="text-lg font-semibold text-slate-900 mb-1">
                      {bill.title}
                    </h3>
                    {bill.venue && (
                      <p className="text-sm text-slate-600">{bill.venue}</p>
                    )}
                  </div>
                  {getStatusBadge(bill.status)}
                </div>

                <div className="bg-slate-50 rounded-lg p-4 mb-4">
                  <div className="flex items-baseline gap-1">
                    <span className="text-2xl font-bold text-slate-900">
                      ${formatUSDC(bill.total_cents)}
                    </span>
                    <span className="text-sm text-slate-600">USDC</span>
                  </div>
                  {bill.subtotal_cents > 0 && (
                    <div className="text-xs text-slate-600 mt-2 space-y-1">
                      <div className="flex justify-between">
                        <span>Subtotal:</span>
                        <span>${formatUSDC(bill.subtotal_cents)}</span>
                      </div>
                      {bill.tax_cents > 0 && (
                        <div className="flex justify-between">
                          <span>Tax:</span>
                          <span>${formatUSDC(bill.tax_cents)}</span>
                        </div>
                      )}
                      {bill.tip_cents > 0 && (
                        <div className="flex justify-between">
                          <span>Tip:</span>
                          <span>${formatUSDC(bill.tip_cents)}</span>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div className="text-xs text-slate-500">
                  Created {new Date(bill.created_at).toLocaleDateString()}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
