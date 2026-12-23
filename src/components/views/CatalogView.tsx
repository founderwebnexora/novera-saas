import React, { useMemo, useState } from 'react';
import { CheckCircle2, Info, RefreshCw, Search, Send, ShoppingBag, Sparkles } from 'lucide-react';
import { useNovera } from '../../context/NoveraContext';
import { formatCurrency, formatRelativeTime } from '../../utils/format';

export const CatalogView: React.FC = () => {
  const { activeTenant, catalog, tenantConversations, sendProductRecommendation, pushToast, setActiveTab } = useNovera();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('All');
  const [inStockOnly, setInStockOnly] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([catalog[0].retailerId, catalog[1].retailerId]);
  const [targetConvId, setTargetConvId] = useState(tenantConversations[0]?.id ?? '');
  const [deliveryMode, setDeliveryMode] = useState<'single_interactive' | 'two_message_detailed'>('single_interactive');
  const [bodyExplanation, setBodyExplanation] = useState(
    'Matched to your woody and sandalwood scent preference from our live Meta Commerce Catalog.'
  );
  const [followUpQuestion, setFollowUpQuestion] = useState('Would you like to reserve a private tasting session?');

  const categories = useMemo(() => ['All', ...Array.from(new Set(catalog.map((p) => p.category)))], [catalog]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return catalog.filter((p) => {
      if (inStockOnly && p.availability !== 'in stock') return false;
      if (category !== 'All' && p.category !== category) return false;
      if (q && !`${p.name} ${p.description} ${p.retailerId}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [catalog, query, category, inStockOnly]);

  const selectedProducts = catalog.filter((p) => selectedIds.includes(p.retailerId));

  const toggleProduct = (id: string) => {
    setSelectedIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 10) return prev;
      return [...prev, id];
    });
  };

  return (
    <div className="h-full overflow-y-auto p-6 space-y-5">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Meta Commerce Catalog & Recommendations</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Sole source of truth: Catalog ID{' '}
            <span className="font-mono text-slate-700">{activeTenant.integration.metaCatalogId}</span> · Synced{' '}
            {formatRelativeTime(catalog[0].lastSyncedAt)}
          </p>
        </div>
        <button
          onClick={() => pushToast('Meta Commerce Catalog re-synced cleanly (read-only mirror)', 'success')}
          className="inline-flex items-center gap-1.5 rounded-lg border border-novera-border bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 shadow-card"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Sync from Meta
        </button>
      </div>

      {/* Policy Guard Banner */}
      <div className="rounded-xl border border-indigo-100 bg-indigo-50/70 p-3.5 flex items-start gap-2.5 text-xs text-indigo-900">
        <Info className="w-4 h-4 shrink-0 text-indigo-600 mt-0.5" />
        <div>
          <span className="font-bold">Strict Catalog Grounding:</span> Product names, prices, images, and stock availability are read directly from Meta Commerce Catalog. Novera AI never invents prices, discounts, or stock status, and defaults to <strong>1 native interactive message</strong> per turn.
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Catalog Grid */}
        <div className="xl:col-span-8 space-y-4">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search catalog SKU, name, notes..."
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-novera-border bg-white text-xs focus:border-novera-indigo focus:outline-none"
              />
            </div>
            <div className="flex items-center gap-1.5 flex-wrap">
              {categories.map((cat) => (
                <button
                  key={cat}
                  onClick={() => setCategory(cat)}
                  className={`rounded-full px-2.5 py-1 text-[11px] font-medium border ${
                    category === cat
                      ? 'bg-novera-indigo border-novera-indigo text-white'
                      : 'bg-white border-novera-border text-slate-600'
                  }`}
                >
                  {cat}
                </button>
              ))}
              <label className="ml-1 flex items-center gap-1.5 text-[11px] font-medium text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={inStockOnly}
                  onChange={(e) => setInStockOnly(e.target.checked)}
                  className="rounded border-slate-300 text-novera-indigo"
                />
                In stock
              </label>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {filtered.map((item) => {
              const selected = selectedIds.includes(item.retailerId);
              return (
                <div
                  key={item.retailerId}
                  onClick={() => toggleProduct(item.retailerId)}
                  className={`cursor-pointer rounded-2xl border bg-white p-3.5 transition-all flex gap-3 shadow-card ${
                    selected ? 'border-novera-indigo ring-2 ring-novera-tint' : 'border-novera-border hover:border-slate-300'
                  }`}
                >
                  <img
                    src={item.imageUrl}
                    alt={item.name}
                    className="w-24 h-24 rounded-xl object-cover border border-slate-100 shrink-0"
                  />
                  <div className="min-w-0 flex-1 flex flex-col">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-xs font-bold text-slate-900 line-clamp-1">{item.name}</h3>
                      {selected ? <CheckCircle2 className="w-4 h-4 text-novera-indigo shrink-0" /> : null}
                    </div>
                    <p className="text-[11px] text-slate-500 line-clamp-2 mt-1 flex-1">{item.description}</p>
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <span className="text-sm font-extrabold text-slate-900 tabular-nums">
                        {formatCurrency(item.priceAmount, item.currency)}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold capitalize ${
                          item.availability === 'in stock'
                            ? 'bg-emerald-50 text-emerald-700'
                            : item.availability === 'out of stock'
                            ? 'bg-rose-50 text-rose-700'
                            : 'bg-amber-50 text-amber-700'
                        }`}
                      >
                        {item.availability}
                      </span>
                    </div>
                    <div className="mt-1 text-[10px] font-mono text-slate-400">SKU: {item.retailerId}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Recommendation Composer & Native WhatsApp Preview */}
        <div className="xl:col-span-4 space-y-4">
          <div className="rounded-2xl border border-novera-border bg-white p-4 shadow-card space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-novera-violet" />
                Live Recommendation Builder
              </h2>
              <span className="text-[11px] font-bold text-novera-indigo tabular-nums">{selectedIds.length}/10</span>
            </div>

            <div>
              <label className="text-[11px] font-semibold text-slate-700">Target Conversation</label>
              <select
                value={targetConvId}
                onChange={(e) => setTargetConvId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-novera-border bg-novera-surface px-2.5 py-1.5 text-xs"
              >
                {tenantConversations.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.customerName} ({c.preferredLanguage.toUpperCase()})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                onClick={() => setDeliveryMode('single_interactive')}
                className={`rounded-lg border p-2 text-left text-[11px] ${
                  deliveryMode === 'single_interactive'
                    ? 'border-novera-indigo bg-novera-soft text-novera-indigo font-bold'
                    : 'border-novera-border text-slate-600'
                }`}
              >
                1-Message Default
                <div className="text-[10px] font-normal opacity-80">Body inside card</div>
              </button>
              <button
                onClick={() => setDeliveryMode('two_message_detailed')}
                className={`rounded-lg border p-2 text-left text-[11px] ${
                  deliveryMode === 'two_message_detailed'
                    ? 'border-novera-indigo bg-novera-soft text-novera-indigo font-bold'
                    : 'border-novera-border text-slate-600'
                }`}
              >
                2-Message Detailed
                <div className="text-[10px] font-normal opacity-80">Text + interactive</div>
              </button>
            </div>

            <textarea
              rows={2}
              value={bodyExplanation}
              onChange={(e) => setBodyExplanation(e.target.value)}
              className="w-full rounded-lg border border-novera-border p-2 text-xs"
              placeholder="Why these products match..."
            />

            <input
              value={followUpQuestion}
              onChange={(e) => setFollowUpQuestion(e.target.value)}
              className="w-full rounded-lg border border-novera-border px-2.5 py-1.5 text-xs"
              placeholder="Short follow-up question..."
            />

            {/* Preview */}
            <div className="rounded-xl wa-wallpaper p-3 border border-slate-200 space-y-2">
              <div className="text-[10px] font-semibold uppercase text-slate-500 flex items-center justify-between">
                <span>WhatsApp Preview</span>
                <span>{selectedProducts.length === 1 ? 'Single-Product' : 'Multi-Product List'}</span>
              </div>
              <div className="rounded-xl rounded-tr-sm bg-wa-out border border-wa-outBorder p-2.5 text-[11px] space-y-2 shadow-sm">
                <p className="text-slate-800">{bodyExplanation}</p>
                {selectedProducts.slice(0, 3).map((p) => (
                  <div key={p.retailerId} className="flex items-center gap-2 rounded-lg bg-white p-1.5 border border-slate-200">
                    <img src={p.imageUrl} alt={p.name} className="w-10 h-10 rounded object-cover" />
                    <div className="min-w-0">
                      <div className="text-[11px] font-semibold text-slate-900 truncate">{p.name}</div>
                      <div className="text-[10px] font-bold text-slate-700 tabular-nums">
                        {formatCurrency(p.priceAmount, p.currency)}
                      </div>
                    </div>
                  </div>
                ))}
                {selectedProducts.length > 3 && (
                  <div className="text-[10px] text-slate-600 font-medium text-center">
                    +{selectedProducts.length - 3} more catalog items
                  </div>
                )}
                <div className="text-[11px] font-semibold text-novera-indigo">{followUpQuestion}</div>
              </div>
            </div>

            <button
              disabled={selectedIds.length === 0 || !targetConvId}
              onClick={() => {
                sendProductRecommendation({
                  conversationId: targetConvId,
                  productIds: selectedIds,
                  bodyExplanation,
                  followUpQuestion,
                  deliveryMode,
                });
                setActiveTab('inbox');
              }}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl novera-gradient py-2.5 text-xs font-semibold text-white shadow-glow disabled:opacity-40"
            >
              <Send className="w-3.5 h-3.5" />
              Send & Meter ({deliveryMode === 'single_interactive' ? '1 outbound msg' : '2 outbound msgs'})
            </button>
          </div>
          <div className="rounded-xl border border-novera-border bg-white p-3.5 text-[11px] text-slate-600 flex items-center gap-2">
            <ShoppingBag className="w-4 h-4 text-novera-indigo shrink-0" />
            Each delivered outbound message is metered individually in Usage & Cost Tracking.
          </div>
        </div>
      </div>
    </div>
  );
};
