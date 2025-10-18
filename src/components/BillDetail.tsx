import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { ArrowLeft, Plus, X, Users, CheckCircle2, AlertCircle } from 'lucide-react';
import { formatUSDC } from '../lib/solana';
import { useNavigate } from './useNavigate';
import type { Database } from '../lib/database.types';

type Bill = Database['public']['Tables']['bills']['Row'];
type Item = Database['public']['Tables']['items']['Row'];
type Participant = Database['public']['Tables']['participants']['Row'];

interface BillDetailProps {
  billId: string;
}

interface ItemAssignment {
  [itemId: string]: string[];
}

interface ParticipantCalculation {
  id: string;
  name: string;
  color: string;
  subtotal: number;
  tax: number;
  tip: number;
  total: number;
}

const PARTICIPANT_COLORS = [
  'bg-blue-500',
  'bg-emerald-500',
  'bg-purple-500',
  'bg-orange-500',
  'bg-pink-500',
  'bg-teal-500',
  'bg-indigo-500',
  'bg-rose-500',
];

export const BillDetail = ({ billId }: BillDetailProps) => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [bill, setBill] = useState<Bill | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [assignments, setAssignments] = useState<ItemAssignment>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showAddParticipant, setShowAddParticipant] = useState(false);
  const [newParticipantName, setNewParticipantName] = useState('');
  const [newParticipantPhone, setNewParticipantPhone] = useState('');
  const [showSuccessToast, setShowSuccessToast] = useState(false);

  useEffect(() => {
    fetchBillData();
  }, [billId]);

  const fetchBillData = async () => {
    const { data: billData, error: billError } = await supabase
      .from('bills')
      .select('*')
      .eq('id', billId)
      .single();

    if (billError) {
      console.error('Error fetching bill:', billError);
      return;
    }

    setBill(billData);

    const { data: itemsData } = await supabase
      .from('items')
      .select('*')
      .eq('bill_id', billId)
      .order('created_at', { ascending: true });

    setItems(itemsData || []);

    const { data: participantsData } = await supabase
      .from('participants')
      .select('*')
      .eq('bill_id', billId)
      .order('created_at', { ascending: true });

    setParticipants(participantsData || []);

    const initialAssignments: ItemAssignment = {};
    (itemsData || []).forEach((item) => {
      initialAssignments[item.id] = [];
    });
    setAssignments(initialAssignments);

    setLoading(false);
  };

  const getParticipantColor = (index: number) => {
    return PARTICIPANT_COLORS[index % PARTICIPANT_COLORS.length];
  };

  const handleAddParticipant = async (e: React.FormEvent) => {
    e.preventDefault();

    let phoneNumber = newParticipantPhone.trim();

    if (phoneNumber) {
      phoneNumber = phoneNumber.replace(/\D/g, '');

      if (phoneNumber.length === 10) {
        phoneNumber = `+1${phoneNumber}`;
      } else if (phoneNumber.length === 11 && phoneNumber.startsWith('1')) {
        phoneNumber = `+${phoneNumber}`;
      } else if (!phoneNumber.startsWith('+')) {
        alert('Please enter a valid phone number (10 digits for US numbers)');
        return;
      }
    }

    const { error } = await supabase.from('participants').insert({
      bill_id: billId,
      name: newParticipantName,
      phone_number: phoneNumber || null,
      wallet_address: null,
    });

    if (error) {
      alert('Failed to add participant');
      return;
    }

    setNewParticipantName('');
    setNewParticipantPhone('');
    setShowAddParticipant(false);
    fetchBillData();
  };

  const handleRemoveParticipant = async (participantId: string) => {
    const confirmed = confirm('Remove this participant? Their item assignments will be cleared.');
    if (!confirmed) return;

    const newAssignments = { ...assignments };
    Object.keys(newAssignments).forEach((itemId) => {
      newAssignments[itemId] = newAssignments[itemId].filter((id) => id !== participantId);
    });
    setAssignments(newAssignments);

    const { error } = await supabase.from('participants').delete().eq('id', participantId);

    if (error) {
      alert('Failed to remove participant');
      return;
    }

    fetchBillData();
  };

  const toggleAssignment = (itemId: string, participantId: string) => {
    setAssignments((prev) => {
      const current = prev[itemId] || [];
      const isAssigned = current.includes(participantId);

      return {
        ...prev,
        [itemId]: isAssigned
          ? current.filter((id) => id !== participantId)
          : [...current, participantId],
      };
    });
  };

  const splitEvenly = (itemId: string) => {
    if (participants.length === 0) return;

    setAssignments((prev) => ({
      ...prev,
      [itemId]: participants.map((p) => p.id),
    }));
  };

  const calculateParticipantTotals = (): ParticipantCalculation[] => {
    if (!bill) return [];

    const calculations: ParticipantCalculation[] = participants.map((participant, index) => {
      let subtotal = 0;

      items.forEach((item) => {
        const assignedParticipants = assignments[item.id] || [];
        if (assignedParticipants.includes(participant.id)) {
          const splitCount = assignedParticipants.length;
          subtotal += Math.round(item.price_cents / splitCount);
        }
      });

      const taxShare =
        bill.subtotal_cents > 0
          ? Math.round((subtotal / bill.subtotal_cents) * bill.tax_cents)
          : 0;

      const tipShare =
        bill.subtotal_cents > 0
          ? Math.round((subtotal / bill.subtotal_cents) * bill.tip_cents)
          : 0;

      return {
        id: participant.id,
        name: participant.name,
        color: getParticipantColor(index),
        subtotal,
        tax: taxShare,
        tip: tipShare,
        total: subtotal + taxShare + tipShare,
      };
    });

    return calculations;
  };

  const getTotalAssignedCents = (): number => {
    let total = 0;
    items.forEach((item) => {
      const assignedCount = (assignments[item.id] || []).length;
      if (assignedCount > 0) {
        total += item.price_cents;
      }
    });
    return total;
  };

  const handleSaveSplit = async () => {
    if (!bill) return;

    const calculations = calculateParticipantTotals();
    const hasUnassignedItems = items.some((item) => (assignments[item.id] || []).length === 0);

    if (hasUnassignedItems) {
      const confirmed = confirm(
        'Some items are not assigned to any participant. Continue anyway?'
      );
      if (!confirmed) return;
    }

    setSaving(true);

    try {
      await supabase.from('owed').delete().eq('bill_id', billId);

      const owedRecords = calculations
        .filter((calc) => calc.total > 0)
        .map((calc) => ({
          bill_id: billId,
          participant_id: calc.id,
          amount_cents: calc.total,
          status: 'pending' as const,
        }));

      if (owedRecords.length > 0) {
        const { error } = await supabase.from('owed').insert(owedRecords);

        if (error) throw error;
      }

      await supabase
        .from('bills')
        .update({ status: 'pending' })
        .eq('id', billId);

      setShowSuccessToast(true);
      setTimeout(() => setShowSuccessToast(false), 3000);

      console.log('Split saved successfully, navigating to payment links page');
      navigate(`/bill/${billId}/payment-links`);
    } catch (error: any) {
      console.error('Error saving split:', error);
      alert('Failed to save split: ' + error.message);
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-50 to-slate-100 flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-emerald-600"></div>
      </div>
    );
  }

  if (!bill) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-50 to-slate-100 flex items-center justify-center">
        <div className="text-center">
          <h2 className="text-2xl font-bold text-slate-900 mb-2">Bill not found</h2>
          <button
            onClick={() => navigate('/dashboard')}
            className="text-emerald-600 hover:text-emerald-700"
          >
            Go back to dashboard
          </button>
        </div>
      </div>
    );
  }

  const isOwner = user?.id === bill.user_id;
  const participantCalculations = calculateParticipantTotals();
  const totalAssigned = getTotalAssignedCents();

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-slate-100">
      <nav className="bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            <button
              onClick={() => navigate('/dashboard')}
              className="flex items-center gap-2 text-slate-700 hover:text-slate-900 transition-colors"
            >
              <ArrowLeft className="w-5 h-5" />
              <span className="font-medium">Back</span>
            </button>

            <div className="flex items-center gap-3">
              <span className="text-sm text-slate-600">
                {participants.length} {participants.length === 1 ? 'participant' : 'participants'}
              </span>
              <span
                className={`px-3 py-1 rounded-full text-sm font-semibold ${
                  bill.status === 'paid'
                    ? 'bg-emerald-100 text-emerald-700'
                    : bill.status === 'pending'
                    ? 'bg-amber-100 text-amber-700'
                    : 'bg-slate-100 text-slate-700'
                }`}
              >
                {bill.status.charAt(0).toUpperCase() + bill.status.slice(1)}
              </span>
            </div>
          </div>
        </div>
      </nav>

      {showSuccessToast && (
        <div className="fixed top-4 right-4 z-50 animate-slide-in-right">
          <div className="bg-emerald-600 text-white px-6 py-3 rounded-lg shadow-lg flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5" />
            <span className="font-medium">Split saved successfully!</span>
          </div>
        </div>
      )}

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="mb-6">
          <h1 className="text-3xl font-bold text-slate-900 mb-2">{bill.title}</h1>
          {bill.venue && <p className="text-slate-600">{bill.venue}</p>}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-6">
            <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-xl font-bold text-slate-900">Items to Split</h2>
                <div className="text-sm text-slate-600">
                  Assigned: ${formatUSDC(totalAssigned)} / ${formatUSDC(bill.subtotal_cents)}
                </div>
              </div>

              {items.length === 0 ? (
                <div className="text-center py-8 text-slate-600">
                  <p>No items in this bill</p>
                </div>
              ) : participants.length === 0 ? (
                <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 flex items-start gap-3">
                  <AlertCircle className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
                  <div className="text-sm text-amber-800">
                    <p className="font-medium mb-1">Add participants first</p>
                    <p>You need to add participants before you can assign items.</p>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  {items.map((item) => {
                    const assignedIds = assignments[item.id] || [];
                    const assignedParticipants = participants.filter((p) =>
                      assignedIds.includes(p.id)
                    );

                    return (
                      <div
                        key={item.id}
                        className="border border-slate-200 rounded-lg p-4 hover:border-slate-300 transition-colors"
                      >
                        <div className="flex items-start justify-between mb-3">
                          <div className="flex-1">
                            <div className="font-semibold text-slate-900">{item.name}</div>
                            <div className="text-sm text-slate-600 mt-1">
                              {item.qty > 1 && `${item.qty} × `}$
                              {formatUSDC(item.price_cents)}
                            </div>
                          </div>
                          <button
                            onClick={() => splitEvenly(item.id)}
                            className="px-3 py-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-md transition-colors"
                          >
                            Split Evenly
                          </button>
                        </div>

                        <div className="flex flex-wrap gap-2">
                          {participants.map((participant, index) => {
                            const isAssigned = assignedIds.includes(participant.id);
                            const color = getParticipantColor(index);

                            return (
                              <button
                                key={participant.id}
                                onClick={() => toggleAssignment(item.id, participant.id)}
                                className={`flex items-center gap-2 px-3 py-1.5 rounded-full text-sm font-medium transition-all ${
                                  isAssigned
                                    ? `${color} text-white shadow-sm`
                                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                                }`}
                              >
                                <div
                                  className={`w-2 h-2 rounded-full ${
                                    isAssigned ? 'bg-white' : color
                                  }`}
                                />
                                {participant.name}
                              </button>
                            );
                          })}
                        </div>

                        {assignedParticipants.length > 0 && (
                          <div className="mt-3 pt-3 border-t border-slate-200">
                            <div className="text-xs text-slate-600">
                              ${formatUSDC(Math.round(item.price_cents / assignedParticipants.length))}{' '}
                              each ({assignedParticipants.length}{' '}
                              {assignedParticipants.length === 1 ? 'person' : 'people'})
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {bill.receipt_image_url && (
              <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-6">
                <h2 className="text-xl font-bold text-slate-900 mb-4">Receipt</h2>
                <img
                  src={bill.receipt_image_url}
                  alt="Receipt"
                  className="max-w-full h-auto rounded-lg border border-slate-200"
                />
              </div>
            )}
          </div>

          <div className="space-y-6">
            <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-6">
              <div className="flex justify-between items-center mb-4">
                <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
                  <Users className="w-5 h-5" />
                  Participants
                </h2>
                {isOwner && (
                  <button
                    onClick={() => setShowAddParticipant(!showAddParticipant)}
                    className="flex items-center gap-1 text-sm text-emerald-600 hover:text-emerald-700 font-medium transition-colors"
                  >
                    <Plus className="w-4 h-4" />
                    Add
                  </button>
                )}
              </div>

              {showAddParticipant && (
                <form
                  onSubmit={handleAddParticipant}
                  className="mb-4 p-4 bg-slate-50 rounded-lg space-y-3"
                >
                  <input
                    type="text"
                    value={newParticipantName}
                    onChange={(e) => setNewParticipantName(e.target.value)}
                    placeholder="Name"
                    required
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                  />
                  <input
                    type="tel"
                    value={newParticipantPhone}
                    onChange={(e) => setNewParticipantPhone(e.target.value)}
                    placeholder="Phone number (optional, for SMS)"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                  />
                  <button
                    type="submit"
                    className="w-full px-4 py-2 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 text-sm font-medium transition-colors"
                  >
                    Add Participant
                  </button>
                </form>
              )}

              <div className="space-y-3">
                {participants.length === 0 ? (
                  <div className="text-center py-8 text-slate-600">
                    <Users className="w-12 h-12 mx-auto mb-3 text-slate-400" />
                    <p className="text-sm">No participants yet</p>
                    <p className="text-xs text-slate-500 mt-1">Add people to split the bill</p>
                  </div>
                ) : (
                  participantCalculations.map((calc, index) => (
                    <div
                      key={calc.id}
                      className="border border-slate-200 rounded-lg p-4 space-y-3 hover:border-slate-300 transition-colors"
                    >
                      <div className="flex items-start justify-between">
                        <div className="flex items-center gap-2 flex-1">
                          <div className={`w-3 h-3 rounded-full ${calc.color}`} />
                          <span className="font-semibold text-slate-900">{calc.name}</span>
                        </div>
                        {isOwner && (
                          <button
                            onClick={() => handleRemoveParticipant(calc.id)}
                            className="text-slate-400 hover:text-red-600 transition-colors"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        )}
                      </div>

                      {calc.subtotal > 0 ? (
                        <div className="space-y-1.5 text-sm">
                          <div className="flex justify-between text-slate-600">
                            <span>Subtotal:</span>
                            <span className="font-medium">${formatUSDC(calc.subtotal)}</span>
                          </div>
                          {calc.tax > 0 && (
                            <div className="flex justify-between text-slate-600">
                              <span>Tax:</span>
                              <span className="font-medium">${formatUSDC(calc.tax)}</span>
                            </div>
                          )}
                          {calc.tip > 0 && (
                            <div className="flex justify-between text-slate-600">
                              <span>Tip:</span>
                              <span className="font-medium">${formatUSDC(calc.tip)}</span>
                            </div>
                          )}
                          <div className="pt-2 border-t border-slate-200">
                            <div className="flex justify-between items-center">
                              <span className="font-semibold text-slate-900">Total:</span>
                              <span className="text-lg font-bold text-slate-900">
                                ${formatUSDC(calc.total)}
                              </span>
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className="text-sm text-slate-500 italic">No items assigned</div>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="bg-slate-50 rounded-lg p-4 space-y-2 text-sm">
              <div className="flex justify-between text-slate-600">
                <span>Bill Subtotal:</span>
                <span className="font-semibold">${formatUSDC(bill.subtotal_cents)}</span>
              </div>
              {bill.tax_cents > 0 && (
                <div className="flex justify-between text-slate-600">
                  <span>Tax:</span>
                  <span className="font-semibold">${formatUSDC(bill.tax_cents)}</span>
                </div>
              )}
              {bill.tip_cents > 0 && (
                <div className="flex justify-between text-slate-600">
                  <span>Tip:</span>
                  <span className="font-semibold">${formatUSDC(bill.tip_cents)}</span>
                </div>
              )}
              <div className="pt-2 border-t border-slate-300">
                <div className="flex justify-between items-center">
                  <span className="font-bold text-slate-900">Bill Total:</span>
                  <span className="text-xl font-bold text-slate-900">
                    ${formatUSDC(bill.total_cents)}
                  </span>
                </div>
              </div>
            </div>

            {isOwner && participants.length > 0 && items.length > 0 && (
              <button
                onClick={handleSaveSplit}
                disabled={saving}
                className="w-full px-6 py-3 bg-gradient-to-r from-emerald-500 to-teal-600 text-white font-semibold rounded-lg hover:from-emerald-600 hover:to-teal-700 transition-all disabled:opacity-50 disabled:cursor-not-allowed shadow-sm"
              >
                {saving ? 'Saving...' : 'Generate Payment Links'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
