/**
 * RepairQuoteGenerator.jsx
 * Upload a photo of damage → AI identifies materials → live price lookup → printable quote
 * Mobile-first design with real-time per-item progress streaming.
 */

import { useState, useEffect, useRef, useCallback } from 'react';
import { fileToBase64 } from '../utils/fileUtils.js';

const RETAILER_LABELS = { homedepot: 'Home Depot', lowes: "Lowe's", ace: 'Ace Hardware', estimate: 'Market Est.' };
const RETAILER_COLORS = { homedepot: 'text-orange-600', lowes: 'text-blue-600', ace: 'text-red-600', estimate: 'text-purple-600' };
const RETAILER_BG     = { homedepot: 'bg-orange-50 border-orange-200', lowes: 'bg-blue-50 border-blue-200', ace: 'bg-red-50 border-red-200', estimate: 'bg-purple-50 border-purple-200' };
const RETAILER_ICON   = { homedepot: '🟠', lowes: '🔵', ace: '🔴', estimate: '〜' };

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

function recomputeSummary(materials, markup) {
  const materialTotal = materials.reduce((s, m) => s + (m.lineCost || 0), 0);
  const labor         = +(materialTotal * markup / 100).toFixed(2);
  return {
    materialTotal:      +materialTotal.toFixed(2),
    laborEstimate:      labor,
    laborMarkupPercent: markup,
    grandTotal:         +(materialTotal + labor).toFixed(2),
    missingPrices:      materials.filter(m => m.lineCost === null).map(m => m.name),
  };
}

function buildClipboardText(damage, materials, summary, quoteNumber, quoteDescription) {
  const lines = [
    `REPAIR ESTIMATE`,
    quoteNumber ? `Quote #: ${quoteNumber}${quoteDescription ? ` — ${quoteDescription}` : ''}` : '',
    `Damage: ${damage.damageType} (${damage.severity})`,
    ``,
    `MATERIALS:`,
    ...materials.map(m => {
      const retailer = m.cheapest ? ` (${RETAILER_LABELS[m.cheapest.retailer] ?? m.cheapest.retailer})` : '';
      const est      = m.isEstimated ? ' ~est' : '';
      return `  ${m.name} — qty ${m.qty} ${m.unit}  →  ${m.lineCost != null ? `$${m.lineCost.toFixed(2)}` : 'N/A'}${retailer}${est}`;
    }),
    ``,
    `TOTAL ESTIMATE: $${summary.grandTotal.toFixed(2)}`,
    ``,
    `Generated: ${new Date().toLocaleString()}`,
  ].filter(l => l !== null);
  return lines.join('\n');
}

function fmt(n) {
  return n != null ? `$${Number(n).toFixed(2)}` : null;
}

// ─────────────────────────────────────────────────────────────────────────────
// Severity badge
// ─────────────────────────────────────────────────────────────────────────────

function SeverityBadge({ severity }) {
  const map = {
    minor:    'bg-green-100 text-green-800',
    moderate: 'bg-yellow-100 text-yellow-800',
    major:    'bg-red-100 text-red-800',
  };
  return (
    <span className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-bold capitalize ${map[severity] || 'bg-gray-100 text-gray-700'}`}>
      {severity}
    </span>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Damage summary card (used in phase 2 and phase 3)
// ─────────────────────────────────────────────────────────────────────────────

function DamageSummaryCard({ damageAnalysis, collapsible = false }) {
  const [open, setOpen] = useState(true);

  return (
    <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden shadow-sm">
      <div
        className={`flex items-start justify-between gap-3 p-4 ${collapsible ? 'cursor-pointer select-none' : ''}`}
        onClick={collapsible ? () => setOpen(o => !o) : undefined}
      >
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="font-bold text-gray-900 text-base leading-tight">{damageAnalysis.damageType}</h3>
            <SeverityBadge severity={damageAnalysis.severity} />
          </div>
          {(!collapsible || open) && (
            <p className="text-sm text-gray-600 mt-1.5 leading-relaxed">{damageAnalysis.repairDescription}</p>
          )}
        </div>
        {collapsible && (
          <span className="text-gray-400 text-xs mt-1 flex-shrink-0">{open ? '▲' : '▼'}</span>
        )}
      </div>

      {open && collapsible && damageAnalysis.repairSteps?.length > 0 && (
        <div className="px-4 pb-4 border-t border-gray-100 pt-3 bg-gray-50">
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Repair Steps</p>
          <ol className="space-y-1">
            {damageAnalysis.repairSteps.map((step, i) => (
              <li key={i} className="text-sm text-gray-700 flex gap-2">
                <span className="text-gray-400 flex-shrink-0">{i + 1}.</span> {step}
              </li>
            ))}
          </ol>
          {damageAnalysis.safetyNotes?.length > 0 && (
            <div className="mt-3 bg-red-50 border border-red-100 rounded-xl p-3">
              <p className="text-xs font-bold text-red-700 mb-1">Safety</p>
              {damageAnalysis.safetyNotes.map((n, i) => (
                <p key={i} className="text-xs text-red-700">{n}</p>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Material row — compact card for phase 3
// ─────────────────────────────────────────────────────────────────────────────

function MaterialCard({ material, index }) {
  const [expanded, setExpanded] = useState(false);
  const { hdBest, lowesBest, aceBest, estimateBest, cheapest } = material;

  const retailerSlots = [
    { key: 'homedepot', best: hdBest },
    { key: 'lowes',     best: lowesBest },
    { key: 'ace',       best: aceBest },
    { key: 'estimate',  best: estimateBest },
  ].filter(s => s.best);

  return (
    <div className="border border-gray-100 rounded-xl overflow-hidden">
      <div
        className="flex items-center gap-3 p-3 cursor-pointer active:bg-gray-100 transition-colors min-h-[48px]"
        onClick={() => setExpanded(e => !e)}
      >
        <span className="w-6 h-6 rounded-full bg-blue-100 text-blue-700 text-xs font-bold flex items-center justify-center flex-shrink-0">
          {index + 1}
        </span>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            <p className="font-semibold text-gray-800 text-sm leading-snug truncate">{material.name}</p>
            {material.isEstimated && (
              <span className="text-xs bg-purple-100 text-purple-700 font-bold px-1.5 py-0.5 rounded-full leading-none flex-shrink-0">~est</span>
            )}
          </div>
          <p className="text-xs text-gray-400">Qty: {material.qty} {material.unit}</p>
        </div>
        <div className="text-right flex-shrink-0 mr-1">
          {material.lineCost != null ? (
            <>
              <p className="font-bold text-gray-900 text-sm">{fmt(material.lineCost)}</p>
              {cheapest && (
                <p className={`text-xs font-semibold ${RETAILER_COLORS[cheapest.retailer] ?? 'text-gray-500'}`}>
                  {RETAILER_ICON[cheapest.retailer] ?? ''} {RETAILER_LABELS[cheapest.retailer] ?? cheapest.retailer}
                </p>
              )}
            </>
          ) : (
            <p className="text-xs text-red-500 font-medium">Not found</p>
          )}
        </div>
        <span className="text-gray-300 text-xs">{expanded ? '▲' : '▼'}</span>
      </div>

      {expanded && (
        <div className="border-t border-gray-100 bg-gray-50 p-3 space-y-2">
          {material.notes && (
            <p className="text-xs text-gray-600 italic">Note: {material.notes}</p>
          )}
          {material.purpose && <p className="text-xs text-gray-500">{material.purpose}</p>}
          {retailerSlots.length > 0 ? (
            <div className="grid grid-cols-2 gap-2">
              {retailerSlots.map(({ key, best }) => (
                <div key={key} className={`rounded-xl p-3 border ${RETAILER_BG[key] ?? 'bg-gray-50 border-gray-200'}`}>
                  <p className={`text-xs font-bold mb-1 ${RETAILER_COLORS[key] ?? 'text-gray-600'}`}>
                    {RETAILER_LABELS[key]}
                  </p>
                  <p className="text-sm text-gray-800 font-medium line-clamp-2 leading-snug">{best.name}</p>
                  <p className="text-base font-bold text-gray-900 mt-0.5">{fmt(best.price)}</p>
                  {best.sku && <p className="text-xs text-gray-400">SKU: {best.sku}</p>}
                  {best.url && (
                    <a
                      href={best.url} target="_blank" rel="noreferrer"
                      className="text-xs text-blue-500 hover:underline mt-1 block"
                      onClick={e => e.stopPropagation()}
                    >
                      View →
                    </a>
                  )}
                  {key === 'estimate' && (
                    <p className="text-xs text-purple-500 mt-0.5">Market estimate</p>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-gray-400">No retailer data found</p>
          )}
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Phase 2: Pricing progress view
// ─────────────────────────────────────────────────────────────────────────────

function PricingProgress({ damageAnalysis, materials, results, completed, total, currentItem }) {
  const pct = total > 0 ? Math.round((completed / total) * 100) : 0;

  return (
    <div className="space-y-4">
      <DamageSummaryCard damageAnalysis={damageAnalysis} />

      {/* Progress bar */}
      <div className="bg-white border border-gray-200 rounded-2xl p-4 shadow-sm">
        <div className="flex items-center justify-between mb-2">
          <p className="text-sm font-semibold text-gray-800">Finding prices…</p>
          <p className="text-sm text-gray-500 tabular-nums">{completed} / {total} items</p>
        </div>
        <div className="w-full h-2.5 bg-gray-100 rounded-full overflow-hidden">
          <div
            className="h-full bg-blue-500 rounded-full transition-all duration-500"
            style={{ width: `${pct}%` }}
          />
        </div>
        {currentItem && (
          <p className="text-xs text-gray-400 mt-2 italic">Searching: {currentItem}</p>
        )}
      </div>

      {/* Streaming results list */}
      {results.some(Boolean) && (
        <div className="space-y-2">
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide px-1">
            Completed ({completed})
          </p>
          {materials.map((m, i) => {
            const r = results[i];
            return (
              <div
                key={i}
                className={`flex items-center gap-3 px-4 py-3 rounded-xl border text-sm transition-all
                  ${r ? 'bg-white border-gray-200' : 'bg-gray-50 border-gray-100 opacity-50'}`}
              >
                <span className="w-5 h-5 rounded-full flex items-center justify-center text-xs flex-shrink-0
                  bg-gray-100 text-gray-500 font-bold">
                  {i + 1}
                </span>
                <span className="flex-1 min-w-0 truncate text-gray-700">{m.name}</span>
                {r == null ? (
                  <span className="text-xs text-yellow-500 font-medium flex-shrink-0">searching…</span>
                ) : r.lineCost != null ? (
                  <span className="text-xs text-green-600 font-bold flex-shrink-0">{fmt(r.lineCost)}</span>
                ) : (
                  <span className="text-xs text-red-500 font-medium flex-shrink-0">Not found</span>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Phase 3: Full quote view
// ─────────────────────────────────────────────────────────────────────────────

function FullQuoteView({ damageAnalysis, materials, laborMarkup, onLaborChange, quoteNumber, quoteDescription, supabaseId }) {
  const summary  = recomputeSummary(materials, laborMarkup);
  const shareUrl = supabaseId ? `${window.location.origin}/?quote=${supabaseId}` : null;

  function getQuoteText() {
    return buildClipboardText(damageAnalysis, materials, summary, quoteNumber, quoteDescription);
  }

  async function handleShare() {
    const text  = getQuoteText();
    const title = quoteNumber ? `${quoteNumber} — ${quoteDescription}` : 'Repair Estimate';
    if (navigator.share) {
      try {
        await navigator.share({ title, text: shareUrl ? `${shareUrl}\n\n${text}` : text, url: shareUrl ?? undefined });
        return;
      } catch { /* cancelled */ }
    }
    await navigator.clipboard.writeText(text).catch(() => {});
    const subject = encodeURIComponent(quoteNumber ? `Repair Quote ${quoteNumber}` : 'Repair Estimate');
    const body    = encodeURIComponent(shareUrl ? `View online: ${shareUrl}\n\n${text}` : text);
    window.open(`mailto:?subject=${subject}&body=${body}`);
  }

  function copyLink() {
    if (shareUrl) navigator.clipboard.writeText(shareUrl);
  }

  return (
    <div className="space-y-4 pb-28">
      {/* Quote number header */}
      {quoteNumber && (
        <div className="bg-blue-50 border border-blue-200 rounded-2xl px-4 py-3">
          <p className="text-xs text-blue-500 font-semibold uppercase tracking-wide">Quote</p>
          <p className="text-base font-black text-blue-900 leading-tight">{quoteNumber}</p>
          {quoteDescription && <p className="text-sm text-blue-700 mt-0.5">{quoteDescription}</p>}
        </div>
      )}

      <DamageSummaryCard damageAnalysis={damageAnalysis} collapsible />

      <div className="space-y-2">
        <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide px-1">
          Materials ({materials.length}) — tap to compare retailers
        </p>
        {materials.map((m, i) => (
          <MaterialCard key={i} material={m} index={i} />
        ))}
      </div>

      {summary.missingPrices?.length > 0 && (
        <div className="bg-yellow-50 border border-yellow-200 rounded-xl p-3">
          <p className="text-xs text-yellow-800">
            Prices not found for: {summary.missingPrices.join(', ')}
          </p>
        </div>
      )}

      {/* Print-only total block — shows materials total only, no labor */}
      <div className="hidden print:block border-t-2 border-gray-900 pt-4 mt-4">
        <div className="flex items-center justify-between">
          <p className="font-bold text-gray-900 text-lg">TOTAL ESTIMATE</p>
          <p className="font-black text-gray-900 text-2xl">{fmt(summary.materialTotal)}</p>
        </div>
        {quoteNumber && <p className="text-xs text-gray-500 mt-1">Quote {quoteNumber} · {new Date().toLocaleDateString()}</p>}
      </div>

      {/* Sticky bottom bar — hidden on print */}
      <div className="fixed bottom-0 left-0 right-0 z-10 bg-gray-900 text-white shadow-2xl print:hidden">
        <div className="max-w-2xl mx-auto px-4 py-3">
          {/* Internal margin adjuster — never shown to client */}
          <div className="flex items-center justify-between text-xs mb-2">
            <span className="text-gray-400">Margin (internal)</span>
            <span className="flex items-center gap-1.5">
              <button
                onClick={() => onLaborChange(Math.max(0, laborMarkup - 5))}
                className="w-6 h-6 rounded bg-gray-700 hover:bg-gray-600 text-white flex items-center justify-center font-bold leading-none"
                aria-label="Decrease margin"
              >−</button>
              <span className="tabular-nums w-8 text-center text-gray-300 font-semibold">{laborMarkup}%</span>
              <button
                onClick={() => onLaborChange(Math.min(200, laborMarkup + 5))}
                className="w-6 h-6 rounded bg-gray-700 hover:bg-gray-600 text-white flex items-center justify-center font-bold leading-none"
                aria-label="Increase margin"
              >+</button>
            </span>
          </div>

          {/* Total + actions */}
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-xs text-gray-400">Total</p>
              <p className="text-xl font-black text-green-400">{fmt(summary.grandTotal)}</p>
            </div>
            <div className="flex gap-1.5 flex-wrap justify-end">
              <button
                onClick={() => window.print()}
                className="px-3 h-11 bg-white text-gray-900 rounded-xl text-xs font-bold hover:bg-gray-100 transition-colors"
              >
                Print
              </button>
              <button
                onClick={() => navigator.clipboard.writeText(getQuoteText())}
                className="px-3 h-11 bg-gray-700 text-white rounded-xl text-xs font-bold hover:bg-gray-600 transition-colors"
              >
                Copy
              </button>
              <button
                onClick={handleShare}
                className="px-3 h-11 bg-blue-600 text-white rounded-xl text-xs font-bold hover:bg-blue-500 transition-colors"
              >
                Share
              </button>
              <button
                onClick={copyLink}
                disabled={!shareUrl}
                className={`px-3 h-11 rounded-xl text-xs font-bold transition-colors
                  ${shareUrl
                    ? 'bg-green-600 text-white hover:bg-green-500'
                    : 'bg-gray-700 text-gray-500 cursor-wait'}`}
                title={shareUrl ? 'Copy shareable link' : 'Saving to cloud…'}
              >
                {shareUrl ? '🔗 Link' : '…'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Main component
// ─────────────────────────────────────────────────────────────────────────────

export function RepairQuoteGenerator({ apiBase = '' }) {
  // step: 0 = upload, 1 = analyzing (waiting for /analyze response),
  //       2 = pricing (polling progress), 3 = complete
  const [step, setStep]               = useState(0);
  const [error, setError]             = useState(null);
  const [preview, setPreview]         = useState(null);
  const [fileName, setFileName]       = useState('');
  const [laborMarkup, setLaborMarkup] = useState(20);
  const [dragging, setDragging]       = useState(false);

  // Phase 1 result
  const [damageAnalysis,   setDamageAnalysis]   = useState(null);
  const [materialList,     setMaterialList]     = useState([]);  // raw material definitions from Claude
  const [quoteNumber,      setQuoteNumber]      = useState(null);
  const [quoteDescription, setQuoteDescription] = useState(null);

  // Phase 2 live state
  const [results,      setResults]      = useState([]);  // enriched results, same length as materialList
  const [completed,    setCompleted]    = useState(0);
  const [currentItem,  setCurrentItem]  = useState('');
  const [jobId,        setJobId]        = useState(null);
  const [supabaseId,   setSupabaseId]   = useState(null); // set when quote is saved to Supabase

  const inputRef    = useRef(null);
  const dragCount   = useRef(0);
  const pollRef     = useRef(null);  // holds setInterval id

  // Running total from results that have resolved so far (phase 2)
  const partialSummary = materialList.length > 0
    ? recomputeSummary(results.filter(Boolean), laborMarkup)
    : null;

  // ── Stop polling helper ────────────────────────────────────────────────────
  const stopPolling = useCallback(() => {
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  // ── Cleanup on unmount ─────────────────────────────────────────────────────
  useEffect(() => () => stopPolling(), [stopPolling]);

  // ── Global drag/drop and paste prevention ─────────────────────────────────
  useEffect(() => {
    const stop  = e => e.preventDefault();
    const paste = e => {
      if (step !== 0) return;
      const items = e.clipboardData?.items ?? [];
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) handleFile(file);
          break;
        }
      }
    };
    document.addEventListener('dragover', stop);
    document.addEventListener('drop',     stop);
    document.addEventListener('paste',    paste);
    return () => {
      document.removeEventListener('dragover', stop);
      document.removeEventListener('drop',     stop);
      document.removeEventListener('paste',    paste);
    };
  }, [step]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Start polling once we have a jobId ────────────────────────────────────
  useEffect(() => {
    if (!jobId) return;

    pollRef.current = setInterval(async () => {
      try {
        const res  = await fetch(`${apiBase}/api/repair-quote/progress/${jobId}`);
        if (!res.ok) throw new Error(`Poll failed: ${res.status}`);
        const job  = await res.json();

        // Update per-item results
        setResults([...job.results]);
        setCompleted(job.completed);
        setCurrentItem(job.currentItem ?? '');
        if (job.supabaseId && !supabaseId) setSupabaseId(job.supabaseId);

        if (job.status === 'complete') {
          stopPolling();
          setStep(3);
        } else if (job.status === 'error') {
          stopPolling();
          setError(job.error || 'Pricing lookup failed');
          setStep(0);
        }
      } catch (err) {
        stopPolling();
        setError(err.message);
        setStep(0);
      }
    }, 800);

    return stopPolling;
  }, [jobId]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── File handling ──────────────────────────────────────────────────────────
  async function handleFile(file) {
    if (!file) return;
    const ext = file.name.split('.').pop().toLowerCase();
    const isImage = ['jpg','jpeg','png','webp','gif'].includes(ext) || file.type.startsWith('image/');
    if (!isImage) {
      setError(`Unsupported file type: ${file.name}. Please use JPG, PNG, or WEBP.`);
      return;
    }

    setFileName(file.name);
    setError(null);
    setPreview(URL.createObjectURL(file));
    setDamageAnalysis(null);
    setMaterialList([]);
    setQuoteNumber(null);
    setQuoteDescription(null);
    setResults([]);
    setCompleted(0);
    setCurrentItem('');
    setJobId(null);
    stopPolling();

    try {
      // ── Phase 1: send to /analyze ────────────────────────────────────
      setStep(1);
      const fileBase64 = await fileToBase64(file);

      const res = await fetch(`${apiBase}/api/repair-quote/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fileBase64, fileName: file.name }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: res.statusText }));
        throw new Error(err.error || 'Analysis failed');
      }

      const data = await res.json();

      setDamageAnalysis(data.damageAnalysis);
      setMaterialList(data.materials ?? []);
      setQuoteNumber(data.quoteNumber ?? null);
      setQuoteDescription(data.quoteDescription ?? null);
      setResults(new Array((data.materials ?? []).length).fill(null));
      setJobId(data.jobId);

      // ── Phase 2: start polling ───────────────────────────────────────
      setStep(2);

    } catch (err) {
      setError(err.message);
      setStep(0);
    }
  }

  function reset() {
    stopPolling();
    setStep(0);
    setError(null);
    setPreview(null);
    setFileName('');
    setDamageAnalysis(null);
    setMaterialList([]);
    setQuoteNumber(null);
    setQuoteDescription(null);
    setResults([]);
    setCompleted(0);
    setCurrentItem('');
    setJobId(null);
    setSupabaseId(null);
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Render
  // ─────────────────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-gray-50 font-sans">
      {/* ── Header ── */}
      <div className="bg-white border-b border-gray-200 sticky top-0 z-10">
        <div className="px-4 max-w-2xl mx-auto py-3 flex items-center justify-between">
          <div>
            <h1 className="text-lg font-bold text-gray-900 leading-tight">Repair Quote Generator</h1>
            {quoteNumber
              ? <p className="text-xs text-blue-600 font-semibold">{quoteNumber}</p>
              : <p className="text-xs text-gray-400 hidden sm:block">Photo → AI damage assessment → live prices → quote</p>
            }
          </div>
          {step > 0 && (
            <button
              onClick={reset}
              className="text-sm text-gray-400 hover:text-gray-600 underline h-12 px-2"
            >
              Start over
            </button>
          )}
        </div>
      </div>

      <div className="px-4 max-w-2xl mx-auto py-4 space-y-4">

        {/* ── Error banner ── */}
        {error && (
          <div className="bg-red-50 border border-red-200 rounded-2xl p-4 text-sm text-red-700">
            <p className="font-bold mb-1">Something went wrong</p>
            <p>{error}</p>
            <button onClick={reset} className="mt-2 text-red-500 underline text-xs h-10 block">
              Try again
            </button>
          </div>
        )}

        {/* ═══════════════════════════════════════════════════════════════
            PHASE 0: Upload zone
        ═══════════════════════════════════════════════════════════════ */}
        {step === 0 && (
          <div
            onClick={() => inputRef.current?.click()}
            onDragEnter={e => { e.preventDefault(); dragCount.current++; setDragging(true); }}
            onDragLeave={e => { e.preventDefault(); dragCount.current--; if (dragCount.current === 0) setDragging(false); }}
            onDragOver={e => e.preventDefault()}
            onDrop={e => {
              e.preventDefault();
              dragCount.current = 0;
              setDragging(false);
              const file = e.dataTransfer.files?.[0] ?? null;
              if (file) handleFile(file);
            }}
            className={`min-h-[60vh] flex flex-col items-center justify-center border-2 border-dashed rounded-2xl
              text-center cursor-pointer transition-all select-none
              ${dragging
                ? 'border-blue-500 bg-blue-50 scale-[1.01]'
                : 'border-gray-300 bg-white hover:border-blue-400 hover:bg-gray-50'
              }`}
          >
            <input
              ref={inputRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={e => e.target.files[0] && handleFile(e.target.files[0])}
            />
            <div className="text-6xl mb-4 select-none">{dragging ? '📂' : '📸'}</div>
            <p className="text-gray-700 font-semibold text-xl px-4">
              {dragging ? 'Drop to analyze!' : 'Drop, paste, or tap to upload a damage photo'}
            </p>
            <p className="text-gray-400 text-sm mt-2 px-6">
              Wall · Drywall · Flooring · Plumbing · Any repair area
            </p>
            <p className="text-gray-300 text-xs mt-4">JPG · PNG · WEBP</p>
          </div>
        )}

        {/* ═══════════════════════════════════════════════════════════════
            PHASE 1: Analyzing (spinner over photo)
        ═══════════════════════════════════════════════════════════════ */}
        {step === 1 && preview && (
          <div className="relative rounded-2xl overflow-hidden border border-gray-200 bg-black">
            <img src={preview} alt="Damage" className="w-full max-h-72 object-cover opacity-60" />
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3">
              <div className="w-12 h-12 border-4 border-white border-t-transparent rounded-full animate-spin" />
              <p className="text-white font-semibold text-sm px-4 text-center">
                AI analyzing damage…
              </p>
            </div>
          </div>
        )}

        {/* ═══════════════════════════════════════════════════════════════
            PHASE 2: Pricing in progress
        ═══════════════════════════════════════════════════════════════ */}
        {step === 2 && damageAnalysis && (
          <>
            {preview && (
              <img src={preview} alt="Damage" className="w-full max-h-48 object-cover rounded-2xl border border-gray-200" />
            )}
            <PricingProgress
              damageAnalysis={damageAnalysis}
              materials={materialList}
              results={results}
              completed={completed}
              total={materialList.length}
              currentItem={currentItem}
            />
          </>
        )}

        {/* ═══════════════════════════════════════════════════════════════
            PHASE 3: Complete
        ═══════════════════════════════════════════════════════════════ */}
        {step === 3 && damageAnalysis && (
          <>
            {preview && (
              <img src={preview} alt="Damage" className="w-full max-h-48 object-cover rounded-2xl border border-gray-200" />
            )}
            <FullQuoteView
              damageAnalysis={damageAnalysis}
              materials={results.filter(Boolean)}
              laborMarkup={laborMarkup}
              onLaborChange={setLaborMarkup}
              quoteNumber={quoteNumber}
              quoteDescription={quoteDescription}
              supabaseId={supabaseId}
            />
          </>
        )}
      </div>

      {/* ── Phase 2 sticky bottom bar (running total while pricing) ── */}
      {step === 2 && completed > 0 && partialSummary && (
        <div className="fixed bottom-0 left-0 right-0 z-10 bg-white border-t border-gray-200 shadow-lg">
          <div className="max-w-2xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs text-gray-400">Running total ({completed} items)</p>
              <p className="text-lg font-black text-gray-900">{fmt(partialSummary.grandTotal)}</p>
            </div>
            <div className="text-xs text-gray-400 text-right">
              <p>Running total</p>
              <p className="text-white font-bold">{fmt(partialSummary.grandTotal)}</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
