/**
 * analyzeDocument.js — Base44 Serverless Function
 *
 * 1. Copy this file into your Base44 project's functions/ directory
 * 2. Set ANTHROPIC_API_KEY in your Base44 project environment variables
 * 3. Call it from the DocAnalyzer component with apiEndpoint pointing to this function's URL
 *
 * Base44 serverless functions receive (req, res) — same shape as Vercel.
 */

import Anthropic from '@anthropic-ai/sdk';

const MEDIA_TYPES = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg',
  png: 'image/png',  gif: 'image/gif',
  webp: 'image/webp', pdf: 'application/pdf',
};

export default async function handler(req, res) {
  // CORS headers — adjust origin in production
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST')   return res.status(405).json({ error: 'Method not allowed' });

  const { fileBase64, textContent, fileName, fileCategory, prompt, model } = req.body;

  if (!fileName || !fileCategory) {
    return res.status(400).json({ error: 'fileName and fileCategory are required' });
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
        flags: ['AI response was not valid JSON'], recommendation: 'review_needed',
      };
    }

    return res.status(200).json({
      success: true, fileName, fileCategory,
      analysis: parsed, rawResponse: rawText,
      model: model || 'claude-sonnet-4-6',
      processedAt: new Date().toISOString(),
    });

  } catch (err) {
    console.error('analyzeDocument error:', err);
    return res.status(500).json({ success: false, error: err.message });
  }
}
