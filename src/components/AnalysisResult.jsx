/**
 * AnalysisResult.jsx
 * Displays the AI analysis for a single file.
 */

const RECOMMENDATION_STYLES = {
  approved:      { bg: 'bg-green-50',  border: 'border-green-200', badge: 'bg-green-100 text-green-700',  icon: '✓' },
  review_needed: { bg: 'bg-yellow-50', border: 'border-yellow-200', badge: 'bg-yellow-100 text-yellow-700', icon: '!' },
  rejected:      { bg: 'bg-red-50',    border: 'border-red-200',    badge: 'bg-red-100 text-red-700',       icon: '✗' },
  informational: { bg: 'bg-blue-50',   border: 'border-blue-200',   badge: 'bg-blue-100 text-blue-700',     icon: 'i' },
};

function ConfidenceBar({ value }) {
  const color = value >= 80 ? 'bg-green-500' : value >= 50 ? 'bg-yellow-500' : 'bg-red-500';
  return (
    <div className="flex items-center gap-2">
      <div className="flex-1 h-2 bg-gray-100 rounded-full overflow-hidden">
        <div className={`h-full rounded-full transition-all ${color}`} style={{ width: `${value}%` }} />
      </div>
      <span className="text-xs font-semibold text-gray-500 w-10 text-right">{value}%</span>
    </div>
  );
}

export function AnalysisResult({ result }) {
  if (!result) return null;

  if (!result.success) {
    return (
      <div className="border border-red-200 bg-red-50 rounded-xl p-4">
        <p className="font-semibold text-red-700">{result.fileName}</p>
        <p className="text-sm text-red-500 mt-1">{result.error}</p>
      </div>
    );
  }

  const a = result.analysis;
  const rec = RECOMMENDATION_STYLES[a.recommendation] || RECOMMENDATION_STYLES.informational;

  return (
    <div className={`border ${rec.border} ${rec.bg} rounded-xl overflow-hidden`}>
      {/* Header */}
      <div className="flex items-start justify-between gap-4 p-4 border-b border-inherit">
        <div className="min-w-0">
          <p className="font-semibold text-gray-800 truncate">{result.fileName}</p>
          <p className="text-xs text-gray-500 mt-0.5">{a.documentType}</p>
        </div>
        <span className={`flex-shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold ${rec.badge}`}>
          <span>{rec.icon}</span>
          {a.recommendation?.replace('_', ' ')}
        </span>
      </div>

      <div className="p-4 space-y-4">
        {/* Confidence */}
        <div>
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">Confidence</p>
          <ConfidenceBar value={a.confidence ?? 0} />
        </div>

        {/* Summary */}
        {a.summary && (
          <div>
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">Summary</p>
            <p className="text-sm text-gray-700 leading-relaxed">{a.summary}</p>
          </div>
        )}

        {/* Key Findings */}
        {a.keyFindings?.length > 0 && (
          <div>
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Key Findings</p>
            <ul className="space-y-1">
              {a.keyFindings.map((f, i) => (
                <li key={i} className="flex gap-2 text-sm text-gray-700">
                  <span className="text-gray-400 mt-0.5">•</span>
                  <span>{f}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Extracted Data */}
        {a.extractedData && Object.keys(a.extractedData).length > 0 && (
          <div>
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Extracted Data</p>
            <div className="bg-white bg-opacity-60 rounded-lg divide-y divide-gray-100 border border-gray-100">
              {Object.entries(a.extractedData).map(([key, value]) => (
                <div key={key} className="flex gap-3 px-3 py-2 text-sm">
                  <span className="text-gray-500 font-medium capitalize min-w-0 flex-shrink-0" style={{ minWidth: '120px' }}>
                    {key.replace(/_/g, ' ')}
                  </span>
                  <span className="text-gray-800 break-words">
                    {typeof value === 'object' ? JSON.stringify(value) : String(value)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Flags */}
        {a.flags?.length > 0 && (
          <div>
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Flags</p>
            <ul className="space-y-1">
              {a.flags.map((flag, i) => (
                <li key={i} className="flex gap-2 text-sm text-yellow-700 bg-yellow-50 border border-yellow-100 rounded-lg px-3 py-2">
                  <span>⚠</span>
                  <span>{flag}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <p className="text-xs text-gray-400">
          Analyzed {new Date(result.processedAt).toLocaleString()} · {result.model}
        </p>
      </div>
    </div>
  );
}

export function ReviewAlert({ batchResult, onApprove, onEscalate }) {
  if (!batchResult) return null;
  const { overallRecommendation, allFlags } = batchResult;
  if (!['review_needed', 'rejected'].includes(overallRecommendation)) return null;

  const isRejected = overallRecommendation === 'rejected';

  return (
    <div className={`rounded-xl border-2 p-5 ${isRejected ? 'border-red-300 bg-red-50' : 'border-yellow-300 bg-yellow-50'}`}>
      <div className="flex items-start gap-3 mb-4">
        <span className="text-2xl">{isRejected ? '🚫' : '⚠️'}</span>
        <div>
          <p className={`font-bold text-lg ${isRejected ? 'text-red-700' : 'text-yellow-800'}`}>
            {isRejected ? 'Document Rejected — Do Not Process' : 'Human Review Required'}
          </p>
          <p className="text-sm text-gray-600 mt-0.5">
            {allFlags.length} issue{allFlags.length !== 1 ? 's' : ''} flagged by AI. Review before taking action.
          </p>
        </div>
      </div>

      {allFlags.length > 0 && (
        <ul className="space-y-1 mb-4">
          {allFlags.map((flag, i) => (
            <li key={i} className="text-sm flex gap-2 text-gray-700">
              <span className="text-yellow-500 flex-shrink-0">•</span> {flag}
            </li>
          ))}
        </ul>
      )}

      {(onApprove || onEscalate) && (
        <div className="flex gap-3 mt-2">
          {onApprove && (
            <button
              onClick={() => onApprove(batchResult)}
              className="flex-1 py-2 px-4 rounded-lg bg-green-600 text-white text-sm font-semibold hover:bg-green-700 transition-colors"
            >
              Override — Approve Anyway
            </button>
          )}
          {onEscalate && (
            <button
              onClick={() => onEscalate(batchResult)}
              className="flex-1 py-2 px-4 rounded-lg bg-gray-700 text-white text-sm font-semibold hover:bg-gray-800 transition-colors"
            >
              Escalate to Manager
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function BatchSummaryCard({ batchResult }) {
  if (!batchResult) return null;

  const rec = RECOMMENDATION_STYLES[batchResult.overallRecommendation] || RECOMMENDATION_STYLES.informational;

  return (
    <div className={`border-2 ${rec.border} ${rec.bg} rounded-xl p-5`}>
      <div className="flex items-center justify-between mb-4">
        <h3 className="font-bold text-gray-800 text-lg">Batch Summary</h3>
        <span className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-sm font-bold ${rec.badge}`}>
          {rec.icon} {batchResult.overallRecommendation?.replace('_', ' ')}
        </span>
      </div>

      <div className="grid grid-cols-3 gap-4 mb-4">
        <div className="text-center">
          <p className="text-2xl font-bold text-gray-800">{batchResult.totalFiles}</p>
          <p className="text-xs text-gray-500">Files</p>
        </div>
        <div className="text-center">
          <p className="text-2xl font-bold text-green-600">{batchResult.successfullyAnalyzed}</p>
          <p className="text-xs text-gray-500">Analyzed</p>
        </div>
        <div className="text-center">
          <p className="text-2xl font-bold text-gray-800">{batchResult.overallConfidence}%</p>
          <p className="text-xs text-gray-500">Avg Confidence</p>
        </div>
      </div>

      {batchResult.allFlags?.length > 0 && (
        <div>
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">All Flags</p>
          <ul className="space-y-1">
            {batchResult.allFlags.map((flag, i) => (
              <li key={i} className="text-sm text-yellow-700 flex gap-2">
                <span>⚠</span> {flag}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
