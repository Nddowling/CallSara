/**
 * api/analyze.js — Vercel serverless function (or any Node.js API route).
 *
 * Deploy to Vercel: this file lives at api/analyze.js and becomes POST /api/analyze
 * For Next.js App Router: copy to app/api/analyze/route.js and export as POST
 *
 * Env var required: ANTHROPIC_API_KEY
 */

import { analyzeDocument } from '../src/core/analyzeDocument.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { fileBase64, textContent, fileName, fileCategory, prompt, model } = req.body;

  if (!fileName || !fileCategory) {
    return res.status(400).json({ error: 'fileName and fileCategory are required' });
  }

  if (fileCategory !== 'text' && !fileBase64) {
    return res.status(400).json({ error: 'fileBase64 is required for non-text files' });
  }

  try {
    const result = await analyzeDocument({
      fileBase64,
      textContent,
      fileName,
      fileCategory,
      prompt,
      model,
      // API key comes from process.env.ANTHROPIC_API_KEY automatically
    });

    return res.status(200).json(result);

  } catch (err) {
    console.error('analyzeDocument error:', err);
    return res.status(500).json({
      success: false,
      error: err.message || 'Analysis failed',
    });
  }
}
