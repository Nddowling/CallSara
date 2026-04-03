/**
 * lookupMaterials.js
 * Search chain per material:
 *   1. Home Depot + Lowe's   (exact query)
 *   2. Home Depot + Lowe's   (first 4 words)
 *   3. Home Depot + Lowe's   (first 2 words)
 *   4. Ace Hardware           (exact query)
 *   5. Google market estimate (exact query) — flagged as estimated
 */

import OpenAI from 'openai';

// ─── parsers ────────────────────────────────────────────────────────────────

function parseJSON(raw) {
  try {
    const cleaned = raw
      .replace(/^```json\s*/im, '').replace(/^```\s*/im, '').replace(/```\s*$/m, '').trim();
    const start = cleaned.indexOf('{');
    const end   = cleaned.lastIndexOf('}');
    if (start === -1 || end === -1) return null;
    return JSON.parse(cleaned.slice(start, end + 1));
  } catch {
    return null;
  }
}

function normalizeStore(store) {
  if (!store) return null;
  const p = parseFloat(store.price);
  return (isNaN(p) || p <= 0) ? null : { ...store, price: p };
}

// ─── search functions ────────────────────────────────────────────────────────

async function searchHDLowes(searchQuery, openai) {
  const prompt = `Search homedepot.com and lowes.com for the current price of: "${searchQuery}"
Return ONLY JSON: {"homedepot":{"name":"...","price":0.00,"unit":"each","url":"...","sku":""},"lowes":{"name":"...","price":0.00,"unit":"each","url":"...","sku":""}}
Set store to null if not found. price must be a positive number or 0 if unavailable.`;

  try {
    const res = await openai.chat.completions.create({
      model: 'gpt-4o-search-preview',
      web_search_options: {},
      messages: [{ role: 'user', content: prompt }],
    });
    const parsed = parseJSON(res.choices[0]?.message?.content ?? '');
    if (!parsed) return null;
    return {
      homedepot: normalizeStore(parsed.homedepot),
      lowes:     normalizeStore(parsed.lowes),
    };
  } catch (err) {
    console.warn(`  [lookup] HD/Lowes search failed for "${searchQuery}":`, err.message);
    return null;
  }
}

async function searchAce(searchQuery, openai) {
  const prompt = `Search acehardware.com for the current retail price of: "${searchQuery}"
Return ONLY JSON: {"ace":{"name":"...","price":0.00,"unit":"each","url":"...","sku":""}}
Set ace to null if not found. price must be a positive number.`;

  try {
    const res = await openai.chat.completions.create({
      model: 'gpt-4o-search-preview',
      web_search_options: {},
      messages: [{ role: 'user', content: prompt }],
    });
    const parsed = parseJSON(res.choices[0]?.message?.content ?? '');
    if (!parsed) return null;
    const ace = normalizeStore(parsed.ace);
    return ace ? { ace } : null;
  } catch (err) {
    console.warn(`  [lookup] Ace search failed for "${searchQuery}":`, err.message);
    return null;
  }
}

async function searchGoogleEstimate(searchQuery, openai) {
  const prompt = `Search Google to find a typical retail price for a construction/repair material: "${searchQuery}"
Look at any retailer or supplier results. Return a reasonable market price estimate.
Return ONLY JSON: {"estimate":{"name":"...","price":0.00,"unit":"each","source":"name of website found"}}
price must be a positive number representing a realistic retail price.`;

  try {
    const res = await openai.chat.completions.create({
      model: 'gpt-4o-search-preview',
      web_search_options: {},
      messages: [{ role: 'user', content: prompt }],
    });
    const parsed = parseJSON(res.choices[0]?.message?.content ?? '');
    if (!parsed) return null;
    const est = normalizeStore(parsed.estimate);
    return est ? { estimate: { ...est, isEstimated: true } } : null;
  } catch (err) {
    console.warn(`  [lookup] Google estimate failed for "${searchQuery}":`, err.message);
    return null;
  }
}

// ─── enrichment ──────────────────────────────────────────────────────────────

function enrichMaterial(material, found) {
  const hd       = found?.homedepot ?? null;
  const lw       = found?.lowes     ?? null;
  const ace      = found?.ace       ?? null;
  const estimate = found?.estimate  ?? null;

  const candidates = [hd, lw, ace, estimate]
    .filter(r => r && r.price > 0)
    .sort((a, b) => a.price - b.price);

  const cheapest  = candidates[0] ?? null;
  const unitCost  = cheapest?.price ?? null;
  const lineCost  = unitCost !== null ? +(unitCost * (material.qty || 1)).toFixed(2) : null;
  const isEstimated = cheapest?.isEstimated === true;

  const retailerLabel = (r) => {
    if (!r) return null;
    if (r === hd)       return 'homedepot';
    if (r === lw)       return 'lowes';
    if (r === ace)      return 'ace';
    if (r === estimate) return 'estimate';
    return 'other';
  };

  return {
    ...material,
    hdBest:      hd       ? { ...hd,       retailer: 'homedepot' } : null,
    lowesBest:   lw       ? { ...lw,       retailer: 'lowes'     } : null,
    aceBest:     ace      ? { ...ace,      retailer: 'ace'       } : null,
    estimateBest:estimate ? { ...estimate, retailer: 'estimate'  } : null,
    cheapest:    cheapest ? { ...cheapest, retailer: retailerLabel(cheapest) } : null,
    unitCost,
    lineCost,
    isEstimated,
  };
}

// ─── full search chain ────────────────────────────────────────────────────────

async function searchWithFallback(material, openai) {
  const words = material.searchQuery.split(' ');
  const hdLowesQueries = [
    material.searchQuery,
    words.slice(0, 4).join(' '),
    words.slice(0, 2).join(' '),
  ];
  const unique = [...new Set(hdLowesQueries.filter(q => q.trim().length > 0))];

  // Attempts 1-3: HD + Lowe's with progressively simpler queries
  for (let i = 0; i < unique.length; i++) {
    if (i > 0) console.log(`  [lookup] HD/Lowes attempt ${i + 1} for "${material.name}" → "${unique[i]}"`);
    const found = await searchHDLowes(unique[i], openai);
    if (found?.homedepot?.price || found?.lowes?.price) return found;
  }

  // Attempt 4: Ace Hardware
  console.log(`  [lookup] Trying Ace Hardware for "${material.name}"...`);
  const aceResult = await searchAce(material.searchQuery, openai);
  if (aceResult?.ace?.price) return aceResult;

  // Attempt 5: Google estimate
  console.log(`  [lookup] Getting Google estimate for "${material.name}"...`);
  const est = await searchGoogleEstimate(material.searchQuery, openai);
  return est ?? null;
}

// ─── public exports ──────────────────────────────────────────────────────────

export async function lookupMaterialPrices(materials, apiKey) {
  const openai = new OpenAI({ apiKey });
  console.log(`[lookup] Searching ${materials.length} materials...`);
  const results = await Promise.all(
    materials.map(async (m) => {
      const found  = await searchWithFallback(m, openai);
      const result = enrichMaterial(m, found);
      const tag    = result.isEstimated ? '~est' : result.cheapest ? '✓' : '✗';
      console.log(`  ${tag} ${m.name}: ${result.lineCost != null ? `$${result.lineCost}` : 'not found'}`);
      return result;
    })
  );
  console.log(`[lookup] Done: ${results.filter(r => r.lineCost != null).length}/${results.length} priced`);
  return results;
}

export async function lookupMaterialPricesWithProgress(materials, apiKey, onProgress) {
  const openai = new OpenAI({ apiKey });
  console.log(`[lookup/progress] Searching ${materials.length} materials in parallel...`);

  await Promise.all(
    materials.map(async (material, index) => {
      const found  = await searchWithFallback(material, openai);
      const result = enrichMaterial(material, found);

      const tag = result.isEstimated ? '~est' : result.cheapest ? '✓' : '✗';
      console.log(`  ${tag} [progress] ${material.name}: ${result.lineCost != null ? `$${result.lineCost} (${result.cheapest?.retailer})` : 'not found'}`);

      onProgress({ index, material, result });
      return result;
    })
  );
}

export function buildQuoteSummary(enrichedMaterials, laborMarkupPercent = 20) {
  const materialTotal = enrichedMaterials.reduce((sum, m) => sum + (m.lineCost || 0), 0);
  const laborCost     = +(materialTotal * (laborMarkupPercent / 100)).toFixed(2);
  return {
    materialTotal:      +materialTotal.toFixed(2),
    laborEstimate:      laborCost,
    laborMarkupPercent,
    grandTotal:         +(materialTotal + laborCost).toFixed(2),
    missingPrices:      enrichedMaterials.filter(m => m.lineCost === null).map(m => m.name),
    estimatedPrices:    enrichedMaterials.filter(m => m.isEstimated).map(m => m.name),
    lineCount:          enrichedMaterials.length,
    generatedAt:        new Date().toISOString(),
  };
}
