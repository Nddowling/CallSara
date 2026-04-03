/**
 * server.js — Local dev API server.
 * Handles POST /api/analyze, proxied from Vite on port 5173.
 * Run via: npm run dev (starts both this and Vite together)
 */

import 'dotenv/config';
import express from 'express';
import Anthropic from '@anthropic-ai/sdk';
import { createClient } from '@supabase/supabase-js';
import { lookupMaterialPrices, lookupMaterialPricesWithProgress, buildQuoteSummary } from './src/core/lookupMaterials.js';
import { CONSTRUCTION_DAMAGE_PROMPT } from './src/utils/promptTemplates.js';
import { randomUUID } from 'crypto';

// ── Supabase client (optional — only used if env vars are set) ────────────────
const supabase = (process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_KEY)
  ? createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY)
  : null;

async function saveQuoteToSupabase(job) {
  if (!supabase) return null;
  const enriched = job.results.filter(Boolean);
  const summary  = buildQuoteSummary(enriched, 0); // materials only, no labor markup for stored record
  try {
    const { data, error } = await supabase
      .from('repair_quotes')
      .insert({
        quote_number:      job.quoteNumber,
        quote_description: job.quoteDescription,
        damage_analysis:   job.damageAnalysis,
        materials:         enriched.map(m => ({
          name:        m.name,
          qty:         m.qty,
          unit:        m.unit,
          lineCost:    m.lineCost,
          isEstimated: m.isEstimated || false,
          cheapest:    m.cheapest ?? null,
          hdBest:      m.hdBest   ?? null,
          lowesBest:   m.lowesBest ?? null,
          aceBest:     m.aceBest  ?? null,
          purpose:     m.purpose  ?? '',
          notes:       m.notes    ?? '',
        })),
        material_total: summary.materialTotal,
      })
      .select('id')
      .single();
    if (error) { console.error('[supabase] Save failed:', error.message); return null; }
    console.log(`[supabase] Saved ${job.quoteNumber} → ${data.id}`);
    return data.id;
  } catch (err) {
    console.error('[supabase] Unexpected error:', err.message);
    return null;
  }
}

// ── Quote number helpers ──────────────────────────────────────────────────────

function generateQuoteNumber() {
  const d    = new Date();
  const date = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  const rand = String(Math.floor(Math.random() * 9000) + 1000);
  return `RQ-${date}-${rand}`;
}

function shortDescription(damageType = '') {
  return damageType
    .split(/[\s,–\-\/]+/)
    .filter(Boolean)
    .slice(0, 5)
    .join(' ');
}

const app  = express();
const PORT = 3001;

const MEDIA_TYPES = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg',
  png: 'image/png',  gif: 'image/gif',
  webp: 'image/webp',
};

// ── In-memory job store ──────────────────────────────────────────────────────
const jobs = new Map();

app.use(express.json({ limit: '25mb' }));

app.post('/api/analyze', async (req, res) => {
  const { fileBase64, textContent, fileName, fileCategory, prompt, model } = req.body;

  if (!fileName || !fileCategory) {
    return res.status(400).json({ error: 'fileName and fileCategory are required' });
  }

  if (!process.env.ANTHROPIC_API_KEY) {
    return res.status(500).json({ error: 'ANTHROPIC_API_KEY is not set in .env' });
  }

  try {
    const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
    const ext    = fileName.split('.').pop().toLowerCase();

    let messageContent;

    if (fileCategory === 'text') {
      messageContent = [{
        type: 'text',
        text: `${prompt}\n\nFile: ${fileName}\n\n${textContent}`,
      }];
    } else if (fileCategory === 'pdf') {
      messageContent = [
        { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: fileBase64 } },
        { type: 'text', text: prompt },
      ];
    } else {
      messageContent = [
        { type: 'image', source: { type: 'base64', media_type: MEDIA_TYPES[ext] || 'image/jpeg', data: fileBase64 } },
        { type: 'text', text: prompt },
      ];
    }

    const response = await client.messages.create({
      model: model || 'claude-sonnet-4-6',
      max_tokens: 1500,
      messages: [{ role: 'user', content: messageContent }],
    });

    const rawText = response.content[0]?.text?.trim() ?? '';
    let parsed;
    try {
      parsed = JSON.parse(rawText.replace(/^```json\s*/i, '').replace(/```\s*$/, '').trim());
    } catch {
      parsed = {
        documentType: 'unknown', summary: rawText,
        keyFindings: [], extractedData: {}, confidence: 0,
        flags: ['AI response was not valid JSON — check raw output'],
        recommendation: 'review_needed',
      };
    }

    console.log(`✓ Analyzed: ${fileName} (${fileCategory}) — confidence: ${parsed.confidence ?? '?'}%`);

    return res.json({
      success: true, fileName, fileCategory,
      analysis: parsed, rawResponse: rawText,
      model: model || 'claude-sonnet-4-6',
      processedAt: new Date().toISOString(),
    });

  } catch (err) {
    console.error(`✗ Error analyzing ${fileName}:`, err.message);
    return res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * POST /api/repair-quote/analyze
 * Async version: runs Claude vision, returns immediately with jobId,
 * then kicks off background price lookup with per-item progress.
 */
app.post('/api/repair-quote/analyze', async (req, res) => {
  const { fileBase64, fileName } = req.body;

  if (!fileBase64 || !fileName) {
    return res.status(400).json({ error: 'fileBase64 and fileName are required' });
  }
  if (!process.env.ANTHROPIC_API_KEY) {
    return res.status(500).json({ error: 'ANTHROPIC_API_KEY not set in .env' });
  }
  if (!process.env.OPENAI_API_KEY) {
    return res.status(500).json({ error: 'OPENAI_API_KEY not set in .env' });
  }

  try {
    const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
    const ext    = fileName.split('.').pop().toLowerCase();
    const mediaType = { jpg:'image/jpeg', jpeg:'image/jpeg', png:'image/png', webp:'image/webp', gif:'image/gif' }[ext] || 'image/jpeg';

    // ── Step 1: Claude analyzes the photo ──────────────────────────────
    console.log(`[repair-quote/analyze] Step 1: Analyzing photo "${fileName}"...`);
    const aiResponse = await client.messages.create({
      model: 'claude-sonnet-4-6',
      max_tokens: 8192,
      messages: [{
        role: 'user',
        content: [
          { type: 'image', source: { type: 'base64', media_type: mediaType, data: fileBase64 } },
          { type: 'text',  text: CONSTRUCTION_DAMAGE_PROMPT },
        ],
      }],
    });

    const rawText = aiResponse.content[0]?.text?.trim() ?? '';

    let damageAnalysis;
    try {
      let jsonStr = rawText;
      jsonStr = jsonStr.replace(/^```json\s*/im, '').replace(/```\s*$/m, '').trim();
      if (!jsonStr.startsWith('{')) {
        const start = jsonStr.indexOf('{');
        const end   = jsonStr.lastIndexOf('}');
        if (start !== -1 && end !== -1) jsonStr = jsonStr.slice(start, end + 1);
      }
      damageAnalysis = JSON.parse(jsonStr);
    } catch {
      console.error('[repair-quote/analyze] JSON parse failed. Raw:', rawText.slice(0, 500));
      return res.status(500).json({ error: 'AI could not parse the damage photo. Try a clearer image.', raw: rawText });
    }

    const materials = damageAnalysis.materials ?? [];
    console.log(`[repair-quote/analyze] Damage: ${damageAnalysis.damageType} — ${materials.length} materials identified`);

    // ── Create job record ──────────────────────────────────────────────
    const jobId           = randomUUID();
    const quoteNumber     = generateQuoteNumber();
    const quoteDescription = shortDescription(damageAnalysis.damageType);
    const job = {
      id: jobId,
      quoteNumber,
      quoteDescription,
      status: 'pricing',
      damageAnalysis,
      materials,
      results: new Array(materials.length).fill(null),
      completed: 0,
      total: materials.length,
      currentItem: materials[0]?.name ?? '',
      summary: null,
      error: null,
      createdAt: Date.now(),
    };
    jobs.set(jobId, job);

    // ── Kick off background price lookup (don't await) ─────────────────
    if (materials.length > 0) {
      lookupMaterialPricesWithProgress(
        materials,
        process.env.OPENAI_API_KEY,
        ({ index, material, result }) => {
          const j = jobs.get(jobId);
          if (!j) return;
          j.results[index] = result;
          j.completed += 1;
          // Update currentItem to the next unresolved material (if any)
          const nextPending = j.results.findIndex((r, i) => i > index && r === null);
          if (nextPending !== -1) {
            j.currentItem = materials[nextPending]?.name ?? '';
          } else {
            j.currentItem = '';
          }
        }
      ).catch(err => {
        const j = jobs.get(jobId);
        if (j) { j.error = err.message; j.status = 'error'; }
      });
    } else {
      // No materials → immediately complete
      job.status = 'complete';
      job.summary = buildQuoteSummary([], 20);
    }

    // Return immediately
    return res.json({ jobId, quoteNumber, quoteDescription, damageAnalysis, materials });

  } catch (err) {
    console.error('[repair-quote/analyze] Error:', err.message);
    return res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * GET /api/repair-quote/progress/:jobId
 * Poll for job progress. Computes summary when all items complete.
 * Cleans up jobs older than 10 minutes.
 */
app.get('/api/repair-quote/progress/:jobId', (req, res) => {
  // Clean up stale jobs (older than 10 minutes)
  const TEN_MINUTES = 10 * 60 * 1000;
  const now = Date.now();
  for (const [id, job] of jobs.entries()) {
    if (now - job.createdAt > TEN_MINUTES) {
      jobs.delete(id);
    }
  }

  const job = jobs.get(req.params.jobId);
  if (!job) {
    return res.status(404).json({ error: 'Job not found or expired' });
  }

  // If all items are done and we haven't finalized yet, compute summary + save to Supabase
  if (job.status === 'pricing' && job.completed === job.total && job.total > 0) {
    const enriched = job.results.filter(Boolean);
    job.summary = buildQuoteSummary(enriched, 20);
    job.status  = 'complete';
    // Save to Supabase async — attach id to job once done
    if (!job.supabaseId) {
      saveQuoteToSupabase(job).then(id => { if (id) job.supabaseId = id; });
    }
  }

  return res.json(job);
});

/**
 * POST /api/repair-quote
 * Step 1: Claude vision identifies damage + materials from photo
 * Step 2: Apify searches Home Depot + Lowe's for each material
 * Step 3: Returns enriched materials list + quote totals
 * (Kept as-is for backwards compatibility)
 */
app.post('/api/repair-quote', async (req, res) => {
  const { fileBase64, fileName, laborMarkup = 20 } = req.body;

  if (!fileBase64 || !fileName) {
    return res.status(400).json({ error: 'fileBase64 and fileName are required' });
  }
  if (!process.env.ANTHROPIC_API_KEY) {
    return res.status(500).json({ error: 'ANTHROPIC_API_KEY not set in .env' });
  }
  if (!process.env.OPENAI_API_KEY) {
    return res.status(500).json({ error: 'OPENAI_API_KEY not set in .env' });
  }

  try {
    const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
    const ext    = fileName.split('.').pop().toLowerCase();
    const mediaType = { jpg:'image/jpeg', jpeg:'image/jpeg', png:'image/png', webp:'image/webp', gif:'image/gif' }[ext] || 'image/jpeg';

    // ── Step 1: Claude analyzes the photo ──────────────────────────────
    console.log(`[repair-quote] Step 1: Analyzing photo "${fileName}"...`);
    const aiResponse = await client.messages.create({
      model: 'claude-sonnet-4-6',
      max_tokens: 8192, // model hard cap — input context is 200k
      messages: [{
        role: 'user',
        content: [
          { type: 'image', source: { type: 'base64', media_type: mediaType, data: fileBase64 } },
          { type: 'text',  text: CONSTRUCTION_DAMAGE_PROMPT },
        ],
      }],
    });

    const rawText = aiResponse.content[0]?.text?.trim() ?? '';
    console.log('[repair-quote] Raw AI response:', rawText.slice(0, 300));

    let damageAnalysis;
    try {
      // Try to extract JSON even if Claude wrapped it in prose
      let jsonStr = rawText;
      // Strip markdown fences
      jsonStr = jsonStr.replace(/^```json\s*/im, '').replace(/```\s*$/m, '').trim();
      // If still not starting with {, find the first { and last }
      if (!jsonStr.startsWith('{')) {
        const start = jsonStr.indexOf('{');
        const end   = jsonStr.lastIndexOf('}');
        if (start !== -1 && end !== -1) jsonStr = jsonStr.slice(start, end + 1);
      }
      damageAnalysis = JSON.parse(jsonStr);
    } catch {
      console.error('[repair-quote] JSON parse failed. Raw:', rawText.slice(0, 500));
      return res.status(500).json({ error: 'AI could not parse the damage photo. Try a clearer image.', raw: rawText });
    }

    console.log(`[repair-quote] Damage: ${damageAnalysis.damageType} — ${damageAnalysis.materials?.length ?? 0} materials identified`);

    if (!damageAnalysis.materials?.length) {
      return res.json({
        success: true,
        damageAnalysis,
        materials: [],
        quoteSummary: buildQuoteSummary([], laborMarkup),
        message: 'No materials identified in the photo.',
      });
    }

    // ── Step 2: Apify price lookup for each material ───────────────────
    console.log(`[repair-quote] Step 2: Looking up prices for ${damageAnalysis.materials.length} materials...`);
    const enrichedMaterials = await lookupMaterialPrices(
      damageAnalysis.materials,
      process.env.OPENAI_API_KEY
    );

    // ── Step 3: Build quote summary ────────────────────────────────────
    const quoteSummary = buildQuoteSummary(enrichedMaterials, laborMarkup);
    console.log(`[repair-quote] Quote total: $${quoteSummary.grandTotal} (materials $${quoteSummary.materialTotal} + labor $${quoteSummary.laborEstimate})`);

    return res.json({
      success: true,
      fileName,
      damageAnalysis,
      materials: enrichedMaterials,
      quoteSummary,
      processedAt: new Date().toISOString(),
    });

  } catch (err) {
    console.error('[repair-quote] Error:', err.message);
    return res.status(500).json({ success: false, error: err.message });
  }
});

app.listen(PORT, () => {
  console.log(`API server running at http://localhost:${PORT}`);
});
