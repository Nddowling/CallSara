/**
 * QuoteViewer.jsx
 * Public client-facing quote view — no labor markup shown.
 * Rendered when /?quote=UUID is in the URL.
 * Fetches directly from Supabase using the anon/public key.
 */

import { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase.js';

const RETAILER_LABELS = { homedepot: 'Home Depot', lowes: "Lowe's", ace: 'Ace Hardware', estimate: 'Market Est.' };
const RETAILER_COLORS = { homedepot: 'text-orange-600', lowes: 'text-blue-600', ace: 'text-red-600', estimate: 'text-purple-600' };
const RETAILER_BG     = { homedepot: 'bg-orange-50 border-orange-200', lowes: 'bg-blue-50 border-blue-200', ace: 'bg-red-50 border-red-200', estimate: 'bg-purple-50 border-purple-200' };
const RETAILER_ICON   = { homedepot: '🟠', lowes: '🔵', ace: '🔴', estimate: '〜' };

function fmt(n) {
  return n != null ? `$${Number(n).toFixed(2)}` : 'N/A';
}

function SeverityBadge({ severity }) {
  const map = { minor: 'bg-green-100 text-green-800', moderate: 'bg-yellow-100 text-yellow-800', major: 'bg-red-100 text-red-800' };
  return (
    <span className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-bold capitalize ${map[severity] || 'bg-gray-100 text-gray-700'}`}>
      {severity}
    </span>
  );
}

// ─── Store Shopping List ───────────────────────────────────────────────────────

function StoreShoppingList({ materials }) {
  const [open, setOpen] = useState(false);

  // Group by cheapest retailer
  const byStore = {};
  for (const m of materials) {
    const r = m.cheapest?.retailer;
    if (!r || r === 'estimate') continue;
    if (!byStore[r]) byStore[r] = [];
    byStore[r].push(m);
  }
  const storeKeys = Object.keys(byStore);
  if (storeKeys.length === 0) return null;

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="w-full h-12 bg-green-600 text-white rounded-xl font-bold text-sm hover:bg-green-500 transition-colors"
      >
        🛒 Shop / Order by Store
      </button>

      {open && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-end" onClick={() => setOpen(false)}>
          <div
            className="bg-white w-full max-h-[85vh] rounded-t-2xl overflow-y-auto"
            onClick={e => e.stopPropagation()}
          >
            <div className="sticky top-0 bg-white border-b border-gray-100 px-4 py-3 flex items-center justify-between">
              <h2 className="font-bold text-gray-900 text-base">Shopping List by Store</h2>
              <button onClick={() => setOpen(false)} className="text-gray-400 hover:text-gray-600 text-2xl leading-none">×</button>
            </div>

            <div className="px-4 py-3 space-y-5">
              {storeKeys.map(retailer => (
                <div key={retailer}>
                  <div className={`rounded-xl border p-3 ${RETAILER_BG[retailer] ?? 'bg-gray-50 border-gray-200'}`}>
                    <p className={`font-bold text-sm mb-1 ${RETAILER_COLORS[retailer] ?? 'text-gray-700'}`}>
                      {RETAILER_ICON[retailer]} {RETAILER_LABELS[retailer]}
                    </p>
                    <p className="text-xs text-gray-500 mb-3">Pickup & delivery available · Tap item to buy</p>
                    <div className="space-y-2">
                      {byStore[retailer].map((m, i) => (
                        <div key={i} className="flex items-center gap-3 bg-white rounded-xl border border-gray-100 p-3">
                          <div className="flex-1 min-w-0">
                            <p className="font-semibold text-gray-800 text-sm leading-snug truncate">{m.name}</p>
                            <p className="text-xs text-gray-400">Qty: {m.qty} {m.unit} · {fmt(m.lineCost)}</p>
                          </div>
                          {m.cheapest?.url ? (
                            <a
                              href={m.cheapest.url}
                              target="_blank"
                              rel="noreferrer"
                              className={`flex-shrink-0 px-3 py-2 rounded-lg text-xs font-bold text-white transition-colors
                                ${retailer === 'homedepot' ? 'bg-orange-500 hover:bg-orange-400' :
                                  retailer === 'lowes'     ? 'bg-blue-600 hover:bg-blue-500' :
                                  retailer === 'ace'       ? 'bg-red-600 hover:bg-red-500' :
                                  'bg-gray-600 hover:bg-gray-500'}`}
                            >
                              Buy →
                            </a>
                          ) : (
                            <span className="text-xs text-gray-300">No link</span>
                          )}
                        </div>
                      ))}
                    </div>
                    <p className="text-xs text-gray-400 mt-3 text-center">
                      Choose pickup or delivery at checkout on {RETAILER_LABELS[retailer]}'s site
                    </p>
                  </div>
                </div>
              ))}
            </div>
            <div className="h-8" />
          </div>
        </div>
      )}
    </>
  );
}

// ─── Material row ──────────────────────────────────────────────────────────────

function QuoteMaterialRow({ material, index }) {
  const [expanded, setExpanded] = useState(false);
  const { cheapest } = material;

  return (
    <div className="border border-gray-100 rounded-xl overflow-hidden">
      <div
        className="flex items-center gap-3 p-3 cursor-pointer active:bg-gray-50 min-h-[52px]"
        onClick={() => setExpanded(e => !e)}
      >
        <span className="w-6 h-6 rounded-full bg-blue-100 text-blue-700 text-xs font-bold flex items-center justify-center flex-shrink-0">
          {index + 1}
        </span>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            <p className="font-semibold text-gray-800 text-sm leading-snug">{material.name}</p>
            {material.isEstimated && (
              <span className="text-xs bg-purple-100 text-purple-700 font-bold px-1.5 py-0.5 rounded-full leading-none">~est</span>
            )}
          </div>
          <p className="text-xs text-gray-400">Qty {material.qty} {material.unit}</p>
        </div>
        <div className="text-right flex-shrink-0 flex items-center gap-2">
          {material.lineCost != null ? (
            <div className="text-right">
              <p className="font-bold text-gray-900 text-sm">{fmt(material.lineCost)}</p>
              {cheapest && (
                <p className={`text-xs font-semibold ${RETAILER_COLORS[cheapest.retailer] ?? 'text-gray-500'}`}>
                  {RETAILER_ICON[cheapest.retailer]} {RETAILER_LABELS[cheapest.retailer] ?? cheapest.retailer}
                </p>
              )}
            </div>
          ) : (
            <p className="text-xs text-red-400">N/A</p>
          )}
          {cheapest?.url && (
            <a
              href={cheapest.url}
              target="_blank"
              rel="noreferrer"
              onClick={e => e.stopPropagation()}
              className={`flex-shrink-0 px-2.5 py-1.5 rounded-lg text-xs font-bold text-white
                ${cheapest.retailer === 'homedepot' ? 'bg-orange-500' :
                  cheapest.retailer === 'lowes'     ? 'bg-blue-600' :
                  cheapest.retailer === 'ace'       ? 'bg-red-600' : 'bg-gray-600'}`}
            >
              Buy →
            </a>
          )}
          <span className="text-gray-300 text-xs ml-1">{expanded ? '▲' : '▼'}</span>
        </div>
      </div>

      {expanded && (
        <div className="border-t border-gray-100 bg-gray-50 p-3 space-y-1.5">
          {material.purpose && <p className="text-xs text-gray-500">{material.purpose}</p>}
          {material.notes   && <p className="text-xs text-gray-400 italic">{material.notes}</p>}
          {cheapest?.url && (
            <a
              href={cheapest.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-xs text-blue-600 hover:underline mt-1"
            >
              View at {RETAILER_LABELS[cheapest.retailer] ?? cheapest.retailer} →
            </a>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Main QuoteViewer ──────────────────────────────────────────────────────────

export function QuoteViewer({ quoteId }) {
  const [quote, setQuote]   = useState(null);
  const [loading, setLoading] = useState(true);
  const [error,   setError]   = useState(null);

  useEffect(() => {
    if (!quoteId) { setError('No quote ID provided.'); setLoading(false); return; }
    if (!supabase) { setError('Quote viewer not configured. Missing Supabase credentials.'); setLoading(false); return; }

    supabase
      .from('repair_quotes')
      .select('*')
      .eq('id', quoteId)
      .single()
      .then(({ data, error: err }) => {
        if (err || !data) {
          setError('Quote not found or has expired.');
        } else {
          setQuote(data);
        }
        setLoading(false);
      });
  }, [quoteId]);

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center space-y-3">
          <div className="w-10 h-10 border-4 border-blue-500 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-gray-500 text-sm">Loading quote…</p>
        </div>
      </div>
    );
  }

  if (error || !quote) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center px-4">
        <div className="bg-white border border-red-200 rounded-2xl p-6 max-w-sm w-full text-center shadow-sm">
          <p className="text-4xl mb-3">🔍</p>
          <p className="font-bold text-gray-900 mb-1">Quote not found</p>
          <p className="text-sm text-gray-500">{error ?? 'This link may have expired.'}</p>
        </div>
      </div>
    );
  }

  const damage    = quote.damage_analysis ?? {};
  const materials = quote.materials ?? [];
  const total     = quote.material_total ?? 0;
  const estimated = materials.filter(m => m.isEstimated);

  return (
    <div className="min-h-screen bg-gray-50 font-sans">
      {/* Header */}
      <div className="bg-white border-b border-gray-200 sticky top-0 z-10 print:static">
        <div className="max-w-2xl mx-auto px-4 py-3">
          <p className="text-xs text-blue-500 font-semibold uppercase tracking-wide">Repair Estimate</p>
          <h1 className="text-lg font-black text-gray-900 leading-tight">{quote.quote_number}</h1>
          {quote.quote_description && <p className="text-sm text-gray-600">{quote.quote_description}</p>}
        </div>
      </div>

      <div className="max-w-2xl mx-auto px-4 py-4 space-y-4">

        {/* Damage card */}
        <div className="bg-white border border-gray-200 rounded-2xl p-4 shadow-sm">
          <div className="flex items-center gap-2 flex-wrap mb-2">
            <h2 className="font-bold text-gray-900">{damage.damageType}</h2>
            {damage.severity && (
              <SeverityBadge severity={damage.severity} />
            )}
          </div>
          {damage.repairDescription && (
            <p className="text-sm text-gray-600 leading-relaxed">{damage.repairDescription}</p>
          )}
        </div>

        {/* Materials */}
        <div className="space-y-2">
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide px-1">
            Materials ({materials.length})
          </p>
          {materials.map((m, i) => (
            <QuoteMaterialRow key={i} material={m} index={i} />
          ))}
        </div>

        {/* Estimated prices note */}
        {estimated.length > 0 && (
          <div className="bg-purple-50 border border-purple-200 rounded-xl p-3">
            <p className="text-xs text-purple-800">
              <span className="font-bold">~est</span> items priced from market estimates — verify current price at your local store.
            </p>
          </div>
        )}

        {/* Total */}
        <div className="bg-white border border-gray-200 rounded-2xl p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <p className="font-semibold text-gray-700">Materials Total</p>
            <p className="text-2xl font-black text-gray-900">{fmt(total)}</p>
          </div>
          <p className="text-xs text-gray-400 mt-1">Prices sourced from Home Depot, Lowe's, and Ace Hardware</p>
        </div>

        {/* Shop / Order */}
        <StoreShoppingList materials={materials} />

        {/* Footer */}
        <div className="text-center py-4">
          <p className="text-xs text-gray-400">
            Quote {quote.quote_number} · Generated {new Date(quote.created_at).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}
          </p>
        </div>
      </div>
    </div>
  );
}
