import { useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../lib/supabase';
import { ArrowLeft, Upload, Plus, Trash2, Loader2, Check, AlertCircle, ChevronDown, ChevronUp, RotateCcw } from 'lucide-react';
import { useNavigate } from './useNavigate';
import { parseReceipt } from '../lib/ocr';

interface LineItem {
  id: string;
  name: string;
  qty: number;
  price_cents: number;
}

export const CreateBill = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [ocrProcessing, setOcrProcessing] = useState(false);
  const [ocrSuccess, setOcrSuccess] = useState(false);
  const [ocrError, setOcrError] = useState<string | null>(null);
  const [rawOcrText, setRawOcrText] = useState<string>('');
  const [showRawText, setShowRawText] = useState(false);
  const [ocrConfidence, setOcrConfidence] = useState<number>(0);
  const [title, setTitle] = useState('');
  const [venue, setVenue] = useState('');
  const [subtotalCents, setSubtotalCents] = useState(0);
  const [taxCents, setTaxCents] = useState(0);
  const [tipCents, setTipCents] = useState(0);
  const [items, setItems] = useState<LineItem[]>([]);
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [parsedItems, setParsedItems] = useState<Set<string>>(new Set());

  const addItem = () => {
    setItems([
      ...items,
      {
        id: crypto.randomUUID(),
        name: '',
        qty: 1,
        price_cents: 0,
      },
    ]);
  };

  const handleFileUpload = async (file: File | null) => {
    if (!file) {
      setReceiptFile(null);
      return;
    }

    setReceiptFile(file);
    setOcrProcessing(true);
    setOcrSuccess(false);
    setOcrError(null);

    try {
      const result = await parseReceipt(file);

      if (result.items.length > 0) {
        const newItems = result.items.map((item) => ({
          id: crypto.randomUUID(),
          name: item.name,
          qty: 1,
          price_cents: item.price,
        }));
        setItems(newItems);
        const newParsedIds = new Set(newItems.map(item => item.id));
        setParsedItems(newParsedIds);

        setTimeout(() => {
          setParsedItems(new Set());
        }, 3000);
      }

      if (result.subtotal > 0) setSubtotalCents(result.subtotal);
      if (result.tax > 0) setTaxCents(result.tax);
      if (result.tip > 0) setTipCents(result.tip);

      setRawOcrText(result.rawText);
      setOcrConfidence(result.confidence);
      setOcrSuccess(true);
    } catch (error: any) {
      setOcrError(error.message);
    } finally {
      setOcrProcessing(false);
    }
  };

  const handleRescan = () => {
    if (receiptFile) {
      handleFileUpload(receiptFile);
    }
  };

  const removeItem = (id: string) => {
    setItems(items.filter((item) => item.id !== id));
  };

  const updateItem = (id: string, field: keyof LineItem, value: any) => {
    setItems(
      items.map((item) =>
        item.id === id ? { ...item, [field]: value } : item
      )
    );
  };

  const calculateTotal = () => {
    return subtotalCents + taxCents + tipCents;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;

    setLoading(true);

    try {
      let receiptUrl = null;

      if (receiptFile) {
        const fileExt = receiptFile.name.split('.').pop();
        const fileName = `${user.id}/${Date.now()}.${fileExt}`;

        const { error: uploadError } = await supabase.storage
          .from('receipts')
          .upload(fileName, receiptFile);

        if (uploadError) throw uploadError;

        const { data: urlData } = supabase.storage
          .from('receipts')
          .getPublicUrl(fileName);

        receiptUrl = urlData.publicUrl;
      }

      const { data: billData, error: billError } = await supabase
        .from('bills')
        .insert({
          user_id: user.id,
          title,
          venue: venue || null,
          receipt_image_url: receiptUrl,
          subtotal_cents: subtotalCents,
          tax_cents: taxCents,
          tip_cents: tipCents,
          total_cents: calculateTotal(),
          status: 'draft',
        })
        .select()
        .single();

      if (billError) throw billError;

      if (items.length > 0) {
        const { error: itemsError } = await supabase.from('items').insert(
          items.map((item) => ({
            bill_id: billData.id,
            name: item.name,
            qty: item.qty,
            price_cents: item.price_cents,
          }))
        );

        if (itemsError) throw itemsError;
      }

      navigate(`/bill/${billData.id}`);
    } catch (error: any) {
      console.error('Error creating bill:', error);
      alert('Failed to create bill: ' + error.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-slate-100">
      <nav className="bg-white border-b border-slate-200">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center h-16">
            <button
              onClick={() => navigate('/dashboard')}
              className="flex items-center gap-2 text-slate-700 hover:text-slate-900"
            >
              <ArrowLeft className="w-5 h-5" />
              Back
            </button>
          </div>
        </div>
      </nav>

      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-6 md:p-8">
          <h1 className="text-3xl font-bold text-slate-900 mb-6">Create New Bill</h1>

          <form onSubmit={handleSubmit} className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-2">
                  Bill Title *
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  required
                  placeholder="Dinner with friends"
                  className="w-full px-4 py-2.5 border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-2">
                  Venue
                </label>
                <input
                  type="text"
                  value={venue}
                  onChange={(e) => setVenue(e.target.value)}
                  placeholder="Restaurant name"
                  className="w-full px-4 py-2.5 border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-2">
                Receipt Image
              </label>
              <div className={`border-2 border-dashed rounded-lg p-6 text-center transition-all ${
                ocrProcessing
                  ? 'border-emerald-400 bg-emerald-50'
                  : ocrSuccess
                  ? 'border-emerald-500 bg-emerald-50'
                  : ocrError
                  ? 'border-red-400 bg-red-50'
                  : 'border-slate-300 hover:border-emerald-500'
              }`}>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => handleFileUpload(e.target.files?.[0] || null)}
                  className="hidden"
                  id="receipt-upload"
                  disabled={ocrProcessing}
                />
                <label
                  htmlFor="receipt-upload"
                  className={`flex flex-col items-center ${
                    ocrProcessing ? 'cursor-wait' : 'cursor-pointer'
                  }`}
                >
                  {ocrProcessing ? (
                    <>
                      <Loader2 className="w-10 h-10 text-emerald-600 mb-2 animate-spin" />
                      <span className="text-sm text-emerald-700 font-medium">
                        Processing receipt...
                      </span>
                      <span className="text-xs text-emerald-600 mt-1">
                        This may take a few seconds
                      </span>
                    </>
                  ) : ocrSuccess ? (
                    <>
                      <Check className="w-10 h-10 text-emerald-600 mb-2" />
                      <span className="text-sm text-emerald-700 font-medium">
                        {receiptFile?.name}
                      </span>
                      <span className="text-xs text-emerald-600 mt-1">
                        Parsed successfully! {ocrConfidence > 0 && `(${Math.round(ocrConfidence)}% confidence)`}
                      </span>
                    </>
                  ) : ocrError ? (
                    <>
                      <AlertCircle className="w-10 h-10 text-red-600 mb-2" />
                      <span className="text-sm text-red-700 font-medium">
                        {receiptFile?.name}
                      </span>
                      <span className="text-xs text-red-600 mt-1">
                        {ocrError}
                      </span>
                    </>
                  ) : (
                    <>
                      <Upload className="w-10 h-10 text-slate-400 mb-2" />
                      <span className="text-sm text-slate-600">
                        {receiptFile ? receiptFile.name : 'Click to upload receipt'}
                      </span>
                      <span className="text-xs text-slate-500 mt-1">
                        PNG, JPG up to 10MB - Auto-extracts items & totals
                      </span>
                    </>
                  )}
                </label>

                {(ocrSuccess || ocrError) && receiptFile && (
                  <button
                    type="button"
                    onClick={handleRescan}
                    className="mt-4 inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-emerald-700 bg-white border border-emerald-300 rounded-lg hover:bg-emerald-50 transition-colors"
                  >
                    <RotateCcw className="w-4 h-4" />
                    Re-scan
                  </button>
                )}
              </div>

              {rawOcrText && (
                <div className="mt-4">
                  <button
                    type="button"
                    onClick={() => setShowRawText(!showRawText)}
                    className="flex items-center gap-2 text-sm text-slate-600 hover:text-slate-900 transition-colors"
                  >
                    {showRawText ? (
                      <ChevronUp className="w-4 h-4" />
                    ) : (
                      <ChevronDown className="w-4 h-4" />
                    )}
                    {showRawText ? 'Hide' : 'Show'} extracted text
                  </button>
                  {showRawText && (
                    <div className="mt-2 p-4 bg-slate-50 rounded-lg border border-slate-200">
                      <pre className="text-xs text-slate-700 whitespace-pre-wrap font-mono">
                        {rawOcrText}
                      </pre>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-2">
                  Subtotal ($)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={(subtotalCents / 100).toFixed(2)}
                  onChange={(e) => setSubtotalCents(Math.round(parseFloat(e.target.value) * 100))}
                  className="w-full px-4 py-2.5 border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-2">
                  Tax ($)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={(taxCents / 100).toFixed(2)}
                  onChange={(e) => setTaxCents(Math.round(parseFloat(e.target.value) * 100))}
                  className="w-full px-4 py-2.5 border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-2">
                  Tip ($)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={(tipCents / 100).toFixed(2)}
                  onChange={(e) => setTipCents(Math.round(parseFloat(e.target.value) * 100))}
                  className="w-full px-4 py-2.5 border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                />
              </div>
            </div>

            <div>
              <div className="flex justify-between items-center mb-4">
                <label className="block text-sm font-medium text-slate-700">
                  Line Items
                </label>
                <button
                  type="button"
                  onClick={addItem}
                  className="flex items-center gap-1 text-sm text-emerald-600 hover:text-emerald-700 font-medium"
                >
                  <Plus className="w-4 h-4" />
                  Add Item
                </button>
              </div>

              <div className="space-y-3">
                {items.map((item, index) => {
                  const isParsed = parsedItems.has(item.id);
                  return (
                    <div
                      key={item.id}
                      className={`flex gap-3 items-start transition-all ${
                        isParsed ? 'bg-emerald-50 -mx-2 px-2 py-1 rounded-lg' : ''
                      }`}
                    >
                      <div className="flex-1">
                        <input
                          type="text"
                          value={item.name}
                          onChange={(e) => updateItem(item.id, 'name', e.target.value)}
                          placeholder="Item name"
                          className={`w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-transparent text-sm ${
                            isParsed ? 'border-emerald-300 bg-white' : 'border-slate-300'
                          }`}
                        />
                      </div>
                      <div className="w-20">
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={item.qty}
                          onChange={(e) => updateItem(item.id, 'qty', parseFloat(e.target.value))}
                          placeholder="Qty"
                          className={`w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-transparent text-sm ${
                            isParsed ? 'border-emerald-300 bg-white' : 'border-slate-300'
                          }`}
                        />
                      </div>
                      <div className="w-28">
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={(item.price_cents / 100).toFixed(2)}
                          onChange={(e) =>
                            updateItem(item.id, 'price_cents', Math.round(parseFloat(e.target.value) * 100))
                          }
                          placeholder="Price"
                          className={`w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-transparent text-sm ${
                            isParsed ? 'border-emerald-300 bg-white' : 'border-slate-300'
                          }`}
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => removeItem(item.id)}
                        className="p-2 text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="bg-slate-50 rounded-lg p-4">
              <div className="flex justify-between items-center text-lg font-semibold">
                <span className="text-slate-700">Total:</span>
                <span className="text-slate-900">${(calculateTotal() / 100).toFixed(2)} USDC</span>
              </div>
            </div>

            <div className="flex gap-3 pt-4">
              <button
                type="button"
                onClick={() => navigate('/dashboard')}
                className="flex-1 px-6 py-3 border border-slate-300 text-slate-700 font-semibold rounded-lg hover:bg-slate-50 transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={loading || !title}
                className="flex-1 px-6 py-3 bg-gradient-to-r from-emerald-500 to-teal-600 text-white font-semibold rounded-lg hover:from-emerald-600 hover:to-teal-700 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {loading ? 'Creating...' : 'Create Bill'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
