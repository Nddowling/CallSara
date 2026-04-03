/**
 * DocAnalyzer.jsx — Main drop-in component.
 *
 * Usage:
 *   <DocAnalyzer apiEndpoint="/api/analyze" prompt="..." promptTemplate="invoice" />
 *
 * Props:
 *   apiEndpoint    {string}  URL of your serverless function (default: /api/analyze)
 *   prompt         {string}  Override the analysis prompt entirely
 *   promptTemplate {string}  Use a named template: 'default' | 'invoice' | 'photo' | 'id_document'
 *   onResults      {func}    Callback with batch results when analysis completes
 *   title          {string}  Card title (default: "AI Document Analyzer")
 *   allowedTypes   {string}  Comma-separated extensions to restrict uploads (optional)
 */

import { useState, useCallback } from 'react';
import { FileDropzone, FileQueueItem } from './FileDropzone.jsx';
import { AnalysisResult, BatchSummaryCard, ReviewAlert } from './AnalysisResult.jsx';
import { fileToBase64, fileToText, getFileCategory } from '../utils/fileUtils.js';
import { TEMPLATES, TEMPLATE_LABELS } from '../utils/promptTemplates.js';

export function DocAnalyzer({
  apiEndpoint = '/api/analyze',
  prompt,
  promptTemplate,           // if passed, locks the template (no selector shown)
  onResults,
  onReviewNeeded,           // callback when batch result = review_needed or rejected
  title = 'AI Document Analyzer',
}) {
  const [queue, setQueue]         = useState([]);
  const [results, setResults]     = useState([]);
  const [batchResult, setBatch]   = useState(null);
  const [running, setRunning]     = useState(false);
  const [error, setError]         = useState(null);
  const [selectedTemplate, setSelectedTemplate] = useState(promptTemplate || 'default');

  const activePrompt = prompt || TEMPLATES[selectedTemplate] || TEMPLATES.default;
  const showSelector = !promptTemplate; // hide selector if template is locked via prop

  const addFiles = useCallback((newFiles) => {
    setQueue(q => [
      ...q,
      ...newFiles.map(f => ({ file: f, status: 'pending' })),
    ]);
  }, []);

  const removeFile = useCallback((file) => {
    setQueue(q => q.filter(item => item.file !== file));
  }, []);

  const updateStatus = (file, status) => {
    setQueue(q => q.map(item => item.file === file ? { ...item, status } : item));
  };

  async function runAnalysis() {
    if (queue.length === 0 || running) return;

    setRunning(true);
    setError(null);
    setResults([]);
    setBatch(null);

    const allResults = [];

    for (const { file } of queue) {
      updateStatus(file, 'analyzing');

      try {
        const category = getFileCategory(file.name);
        let fileBase64 = null;
        let textContent = null;

        if (category === 'text') {
          textContent = await fileToText(file);
        } else {
          fileBase64 = await fileToBase64(file);
        }

        const response = await fetch(apiEndpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fileBase64,
            textContent,
            fileName: file.name,
            fileCategory: category,
            prompt: activePrompt,
          }),
        });

        if (!response.ok) {
          const err = await response.json().catch(() => ({ error: response.statusText }));
          throw new Error(err.error || 'Analysis failed');
        }

        const result = await response.json();
        allResults.push(result);
        setResults(r => [...r, result]);
        updateStatus(file, 'done');

      } catch (err) {
        const errorResult = {
          success: false,
          fileName: file.name,
          error: err.message,
          processedAt: new Date().toISOString(),
        };
        allResults.push(errorResult);
        setResults(r => [...r, errorResult]);
        updateStatus(file, 'error');
      }
    }

    // Build batch summary
    const successful = allResults.filter(r => r.success);
    const avgConf = successful.length > 0
      ? Math.round(successful.reduce((s, r) => s + (r.analysis?.confidence ?? 0), 0) / successful.length)
      : 0;
    const recs = successful.map(r => r.analysis?.recommendation);
    const overallRec = recs.includes('rejected')       ? 'rejected'
      : recs.includes('review_needed') ? 'review_needed'
      : successful.length > 0          ? 'approved'
      : 'informational';

    const summary = {
      totalFiles: allResults.length,
      successfullyAnalyzed: successful.length,
      failedCount: allResults.length - successful.length,
      overallConfidence: avgConf,
      overallRecommendation: overallRec,
      allFlags: successful.flatMap(r => r.analysis?.flags ?? []),
      results: allResults,
      processedAt: new Date().toISOString(),
    };

    setBatch(summary);
    onResults?.(summary);
    if (['review_needed', 'rejected'].includes(summary.overallRecommendation)) {
      onReviewNeeded?.(summary);
    }
    setRunning(false);
  }

  function reset() {
    setQueue([]);
    setResults([]);
    setBatch(null);
    setError(null);
    setRunning(false);
  }

  const pendingCount   = queue.filter(i => i.status === 'pending').length;
  const analyzingCount = queue.filter(i => i.status === 'analyzing').length;

  return (
    <div className="max-w-3xl mx-auto p-4 space-y-6 font-sans">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-gray-900">{title}</h1>
        {(results.length > 0 || queue.length > 0) && !running && (
          <button
            onClick={reset}
            className="text-sm text-gray-500 hover:text-gray-700 underline"
          >
            Start over
          </button>
        )}
      </div>

      {/* Template selector */}
      {showSelector && (
        <div className="flex items-center gap-3">
          <label className="text-sm font-semibold text-gray-500 whitespace-nowrap">Analyze as:</label>
          <select
            value={selectedTemplate}
            onChange={e => setSelectedTemplate(e.target.value)}
            disabled={running}
            className="flex-1 text-sm border border-gray-200 rounded-lg px-3 py-2 bg-white text-gray-700 focus:outline-none focus:ring-2 focus:ring-blue-400 disabled:opacity-50"
          >
            {Object.entries(TEMPLATE_LABELS).map(([key, label]) => (
              <option key={key} value={key}>{label}</option>
            ))}
          </select>
        </div>
      )}

      {/* Drop zone */}
      <FileDropzone onFilesAdded={addFiles} disabled={running} />

      {/* File queue */}
      {queue.length > 0 && (
        <div className="space-y-2">
          <p className="text-sm font-semibold text-gray-500 uppercase tracking-wide">
            Files ({queue.length})
          </p>
          {queue.map(({ file, status }) => (
            <FileQueueItem
              key={file.name + file.size}
              file={file}
              status={status}
              onRemove={removeFile}
            />
          ))}
        </div>
      )}

      {/* Error */}
      {error && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Analyze button */}
      {queue.length > 0 && (
        <button
          onClick={runAnalysis}
          disabled={running || pendingCount === 0}
          className={`
            w-full py-3 px-6 rounded-xl font-semibold text-white transition-all
            ${running
              ? 'bg-blue-400 cursor-not-allowed'
              : 'bg-blue-600 hover:bg-blue-700 active:scale-[0.99] shadow-md hover:shadow-lg'
            }
          `}
        >
          {running
            ? `Analyzing ${analyzingCount > 0 ? `(${queue.filter(i=>i.status==='done'||i.status==='error').length}/${queue.length})` : ''}…`
            : `Analyze ${queue.length} file${queue.length !== 1 ? 's' : ''}`
          }
        </button>
      )}

      {/* Review alert — shown above summary when action needed */}
      {batchResult && (
        <ReviewAlert
          batchResult={batchResult}
          onApprove={onReviewNeeded ? undefined : (r) => alert('Approved: ' + r.overallRecommendation)}
          onEscalate={onReviewNeeded ? undefined : (r) => alert('Escalated to manager')}
        />
      )}

      {/* Batch summary */}
      {batchResult && <BatchSummaryCard batchResult={batchResult} />}

      {/* Individual results */}
      {results.length > 0 && (
        <div className="space-y-4">
          <p className="text-sm font-semibold text-gray-500 uppercase tracking-wide">Results</p>
          {results.map((r, i) => (
            <AnalysisResult key={i} result={r} />
          ))}
        </div>
      )}
    </div>
  );
}
