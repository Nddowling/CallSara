/**
 * analyzeDocument.js — Core AI analysis logic.
 *
 * Platform-agnostic pure async function. Import this anywhere:
 *   - Vercel API route
 *   - Base44 serverless function
 *   - Next.js route handler
 *   - Node.js script
 *
 * Requires: ANTHROPIC_API_KEY in environment, or passed directly.
 */

import Anthropic from '@anthropic-ai/sdk';
import { DEFAULT_PROMPT } from '../utils/promptTemplates.js';
import { MEDIA_TYPES } from '../utils/fileUtils.js';

const DEFAULT_MODEL = 'claude-sonnet-4-6';

/**
 * Analyzes a single document or image using Claude vision.
 *
 * @param {Object} options
 * @param {string} options.fileBase64   - Raw base64 string (no data URI prefix)
 * @param {string} options.fileName     - Original file name (used for extension detection)
 * @param {string} options.fileCategory - 'image' | 'pdf' | 'text'
 * @param {string} [options.textContent]- For text files, the raw text content
 * @param {string} [options.prompt]     - Override the default analysis prompt
 * @param {string} [options.apiKey]     - Anthropic API key (falls back to process.env)
 * @param {string} [options.model]      - Claude model to use
 * @returns {Promise<AnalysisResult>}
 */
export async function analyzeDocument({
  fileBase64,
  fileName,
  fileCategory,
  textContent,
  prompt = DEFAULT_PROMPT,
  apiKey,
  model = DEFAULT_MODEL,
}) {
  const client = new Anthropic({
    apiKey: apiKey || process.env.ANTHROPIC_API_KEY,
  });

  const ext = fileName.split('.').pop().toLowerCase();
  let messageContent;

  if (fileCategory === 'text') {
    // Plain text / CSV — send as text block
    messageContent = [
      {
        type: 'text',
        text: `${prompt}\n\nFile name: ${fileName}\n\nContent:\n${textContent}`,
      },
    ];
  } else if (fileCategory === 'pdf') {
    // PDF — Claude supports native PDF via document block
    messageContent = [
      {
        type: 'document',
        source: {
          type: 'base64',
          media_type: 'application/pdf',
          data: fileBase64,
        },
      },
      {
        type: 'text',
        text: prompt,
      },
    ];
  } else {
    // Image — vision
    const mediaType = MEDIA_TYPES[ext] || 'image/jpeg';
    messageContent = [
      {
        type: 'image',
        source: {
          type: 'base64',
          media_type: mediaType,
          data: fileBase64,
        },
      },
      {
        type: 'text',
        text: prompt,
      },
    ];
  }

  const response = await client.messages.create({
    model,
    max_tokens: 1500,
    messages: [{ role: 'user', content: messageContent }],
  });

  const rawText = response.content[0]?.text?.trim() ?? '';

  let parsed;
  try {
    // Strip markdown fences if the model added them anyway
    const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```\s*$/, '').trim();
    parsed = JSON.parse(cleaned);
  } catch {
    // If JSON parse fails, return raw as summary
    parsed = {
      documentType: 'unknown',
      summary: rawText,
      keyFindings: [],
      extractedData: {},
      confidence: 0,
      flags: ['AI response was not valid JSON — review raw output'],
      recommendation: 'review_needed',
    };
  }

  return {
    success: true,
    fileName,
    fileCategory,
    analysis: parsed,
    rawResponse: rawText,
    model,
    processedAt: new Date().toISOString(),
  };
}

/**
 * Analyzes multiple documents in sequence.
 * Returns an array of results plus a rolled-up summary.
 *
 * @param {Array}  files    - Array of file objects (same shape as analyzeDocument options)
 * @param {Object} options  - Shared options (apiKey, model, prompt)
 * @returns {Promise<BatchAnalysisResult>}
 */
export async function analyzeDocumentBatch(files, options = {}) {
  const results = [];

  for (const file of files) {
    try {
      const result = await analyzeDocument({ ...file, ...options });
      results.push(result);
    } catch (err) {
      results.push({
        success: false,
        fileName: file.fileName,
        error: err.message,
        processedAt: new Date().toISOString(),
      });
    }
  }

  const successful   = results.filter(r => r.success);
  const avgConfidence = successful.length > 0
    ? Math.round(successful.reduce((sum, r) => sum + (r.analysis?.confidence ?? 0), 0) / successful.length)
    : 0;

  const allFlags = successful.flatMap(r => r.analysis?.flags ?? []);
  const recommendations = successful.map(r => r.analysis?.recommendation);
  const overallRecommendation = recommendations.includes('rejected')       ? 'rejected'
    : recommendations.includes('review_needed') ? 'review_needed'
    : 'approved';

  return {
    totalFiles:            results.length,
    successfullyAnalyzed:  successful.length,
    failedCount:           results.length - successful.length,
    overallConfidence:     avgConfidence,
    overallRecommendation,
    allFlags,
    results,
    processedAt: new Date().toISOString(),
  };
}
