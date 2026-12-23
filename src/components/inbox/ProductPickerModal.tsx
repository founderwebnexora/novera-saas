import React, { useMemo, useState } from 'react';
import { Check, Info, Package, Search, Send, ShoppingBag, X } from 'lucide-react';
import type { CatalogProduct } from '../../types/novera';
import { formatCurrency } from '../../utils/format';

interface ProductPickerModalProps {
  open: boolean;
  products: CatalogProduct[];
  catalogId: string;
  customerName: string;
  onClose: () => void;
  onSend: (payload: {
    productIds: string[];
    bodyExplanation: string;
    followUpQuestion: string;
    deliveryMode: 'single_interactive' | 'two_message_detailed';
  }) => void;
}

export const ProductPickerModal: React.FC<ProductPickerModalProps> = ({
  open,
  products,
  catalogId,
  customerName,
  onClose,
  onSend,
}) => {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('All');
  const [maxPrice, setMaxPrice] = useState<string>('');
  const [inStockOnly, setInStockOnly] = useState(true);
  const [selected, setSelected] = useState<string[]>([]);
  const [deliveryMode, setDeliveryMode] = useState<'single_interactive' | 'two_message_detailed'>('single_interactive');
  const [bodyExplanation, setBodyExplanation] = useState(
    'Based on your requirements, these in-stock options from our Meta Catalog are the closest match.'
  );
  const [followUpQuestion, setFollowUpQuestion] = useState('Would you like to book a consultation or confirm quantities?');

  const categories = useMemo(
    () => ['All', ...Array.from(new Set(products.map((p) => p.category)))],
    [products]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const maxP = maxPrice ? Number(maxPrice) : undefined;
    return products.filter((p) => {
      if (inStockOnly && p.availability !== 'in stock') return false;
      if (category !== 'All' && p.category !== category) return false;
      if (maxP && !Number.isNaN(maxP) && p.priceAmount > maxP) return false;
      if (q && !`${p.name} ${p.description} ${p.category} ${p.retailerId}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [products, query, category, maxPrice, inStockOnly]);

  if (!open) return null;

  const toggle = (retailerId: string) => {
    setSelected((prev) => {
      if (prev.includes(retailerId)) return prev.filter((id) => id !== retailerId);
      if (prev.length >= 10) return prev; // Max 10 items per Meta recommendation rule
      return [...prev, retailerId];
    });
  };

  const handleSubmit = () => {
    if (selected.length === 0) return;
    onSend({
      productIds: selected,
      bodyExplanation: bodyExplanation.trim(),
      followUpQuestion: followUpQuestion.trim(),
      deliveryMode,
    });
    setSelected([]);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-[2px] p-4">
      <div className="w-full max-w-4xl max-h-[90vh] bg-white rounded-2xl shadow-elevated border border-novera-border flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-novera-border flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <ShoppingBag className="w-4 h-4 text-novera-indigo" />
              Meta Commerce Catalog Recommendation
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Source of truth: Catalog ID <span className="font-mono text-slate-700">{catalogId}</span> · Sending to{' '}
              <span className="font-semibold text-slate-700">{customerName}</span> (select 1–10 items)
            </p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 flex-1 min-h-0">
          {/* Left catalog filter & picker */}
          <div className="md:col-span-7 border-r border-novera-border flex flex-col min-h-0">
            <div className="p-3 border-b border-novera-border space-y-2 bg-slate-50/60">
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Search name, notes, SKU..."
                    className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-novera-border bg-white focus:border-novera-indigo focus:outline-none"
                  />
                </div>
                <input
                  value={maxPrice}
                  onChange={(e) => setMaxPrice(e.target.value)}
                  type="number"
                  placeholder="Max ₹"
                  className="w-24 px-2.5 py-1.5 text-xs rounded-lg border border-novera-border bg-white focus:border-novera-indigo focus:outline-none"
                />
              </div>
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex gap-1 flex-wrap">
                  {categories.map((cat) => (
                    <button
                      key={cat}
                      onClick={() => setCategory(cat)}
                      className={`px-2 py-0.5 rounded-full text-[11px] font-medium transition-colors ${
                        category === cat
                          ? 'bg-novera-indigo text-white'
                          : 'bg-white border border-novera-border text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
                <label className="flex items-center gap-1.5 text-[11px] text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={inStockOnly}
                    onChange={(e) => setInStockOnly(e.target.checked)}
                    className="rounded border-slate-300 text-novera-indigo focus:ring-novera-indigo"
                  />
                  In stock only
                </label>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-3 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {filtered.map((item) => {
                const isSelected = selected.includes(item.retailerId);
                return (
                  <button
                    key={item.retailerId}
                    onClick={() => toggle(item.retailerId)}
                    className={`text-left rounded-xl border p-2.5 transition-all flex gap-2.5 ${
                      isSelected
                        ? 'border-novera-indigo bg-novera-soft ring-1 ring-novera-indigo'
                        : 'border-novera-border bg-white hover:border-slate-300'
                    }`}
                  >
                    <img src={item.imageUrl} alt={item.name} className="w-16 h-16 rounded-lg object-cover shrink-0 border border-slate-100" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-1">
                        <span className="text-xs font-semibold text-slate-900 line-clamp-1">{item.name}</span>
                        {isSelected ? (
                          <span className="w-4 h-4 rounded-full bg-novera-indigo text-white flex items-center justify-center shrink-0">
                            <Check className="w-2.5 h-2.5" />
                          </span>
                        ) : null}
                      </div>
                      <div className="text-[11px] font-bold text-slate-800 tabular-nums mt-0.5">
                        {formatCurrency(item.priceAmount, item.currency)}
                      </div>
                      <div className="flex items-center gap-1.5 mt-1">
                        <span
                          className={`text-[10px] font-medium px-1.5 py-0.5 rounded capitalize ${
                            item.availability === 'in stock'
                              ? 'bg-emerald-50 text-emerald-700'
                              : item.availability === 'out of stock'
                              ? 'bg-rose-50 text-rose-700'
                              : 'bg-amber-50 text-amber-700'
                          }`}
                        >
                          {item.availability}
                        </span>
                        <span className="text-[9px] font-mono text-slate-400 truncate">{item.retailerId}</span>
                      </div>
                    </div>
                  </button>
                );
              })}
              {filtered.length === 0 && (
                <div className="col-span-2 py-12 text-center text-xs text-slate-500">
                  <Package className="w-6 h-6 mx-auto mb-2 text-slate-300" />
                  No Meta Catalog items match your filter criteria.
                </div>
              )}
            </div>
          </div>

          {/* Right message composition & metering preview */}
          <div className="md:col-span-5 p-4 flex flex-col gap-3 overflow-y-auto bg-slate-50/40">
            <div className="rounded-xl border border-indigo-100 bg-indigo-50/70 p-2.5 text-[11px] text-indigo-900 flex gap-2">
              <Info className="w-4 h-4 shrink-0 text-indigo-600 mt-0.5" />
              <span>
                Prices, names, descriptions, and stock are pulled directly from Meta Catalog — never invented.
              </span>
            </div>

            <div>
              <label className="text-[11px] font-semibold text-slate-700">Interactive Message Type</label>
              <div className="mt-1 flex items-center gap-2 text-xs">
                <span className="px-2 py-1 rounded-lg bg-white border border-novera-border font-medium text-slate-800">
                  {selected.length <= 1 ? 'Single-Product Message' : `Multi-Product List (${selected.length}/10)`}
                </span>
              </div>
            </div>

            <div>
              <label className="text-[11px] font-semibold text-slate-700">Delivery & Metering Mode</label>
              <div className="mt-1 grid grid-cols-2 gap-1.5">
                <button
                  onClick={() => setDeliveryMode('single_interactive')}
                  className={`rounded-lg border p-2 text-left transition-all ${
                    deliveryMode === 'single_interactive'
                      ? 'border-novera-indigo bg-novera-soft text-novera-indigo'
                      : 'border-novera-border bg-white text-slate-600'
                  }`}
                >
                  <div className="text-[11px] font-bold">1-Message (Default)</div>
                  <div className="text-[10px] opacity-80">Body text inside card</div>
                </button>
                <button
                  onClick={() => setDeliveryMode('two_message_detailed')}
                  className={`rounded-lg border p-2 text-left transition-all ${
                    deliveryMode === 'two_message_detailed'
                      ? 'border-novera-indigo bg-novera-soft text-novera-indigo'
                      : 'border-novera-border bg-white text-slate-600'
                  }`}
                >
                  <div className="text-[11px] font-bold">2-Message Detailed</div>
                  <div className="text-[10px] opacity-80">Text + catalog card</div>
                </button>
              </div>
            </div>

            <div>
              <label className="text-[11px] font-semibold text-slate-700">Contextual Body Explanation</label>
              <textarea
                rows={3}
                value={bodyExplanation}
                onChange={(e) => setBodyExplanation(e.target.value)}
                className="mt-1 w-full rounded-lg border border-novera-border bg-white p-2 text-xs focus:border-novera-indigo focus:outline-none"
              />
            </div>

            <div>
              <label className="text-[11px] font-semibold text-slate-700">Relevant Follow-up Question</label>
              <input
                value={followUpQuestion}
                onChange={(e) => setFollowUpQuestion(e.target.value)}
                className="mt-1 w-full rounded-lg border border-novera-border bg-white px-2.5 py-2 text-xs focus:border-novera-indigo focus:outline-none"
              />
            </div>

            <div className="mt-auto pt-3 border-t border-novera-border flex items-center justify-between gap-2">
              <div className="text-[11px] text-slate-500">
                Meters <span className="font-bold text-slate-800">{deliveryMode === 'single_interactive' ? '1' : '2'} outbound msg</span>
              </div>
              <button
                disabled={selected.length === 0}
                onClick={handleSubmit}
                className="inline-flex items-center gap-1.5 rounded-lg novera-gradient px-4 py-2 text-xs font-semibold text-white shadow-glow disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Send className="w-3.5 h-3.5" />
                Send {selected.length > 0 ? `(${selected.length})` : ''}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
