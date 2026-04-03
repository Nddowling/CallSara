import React, { useState } from 'react';
import ReactDOM from 'react-dom/client';
import { DocAnalyzer } from './components/DocAnalyzer.jsx';
import { RepairQuoteGenerator } from './components/RepairQuoteGenerator.jsx';
import { QuoteViewer } from './components/QuoteViewer.jsx';
import './index.css';

const TABS = [
  { id: 'repair',   label: '🔧 Repair Quote',       desc: 'Photo → materials → live prices' },
  { id: 'docs',     label: '📄 Document Analyzer',   desc: 'Analyze any doc or image' },
];

function App() {
  const [tab, setTab] = useState('repair');

  // If ?quote=UUID is in the URL, show the public client-facing quote view
  const quoteId = new URLSearchParams(window.location.search).get('quote');
  if (quoteId) {
    return <QuoteViewer quoteId={quoteId} />;
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Tab bar */}
      <div className="bg-white border-b border-gray-200 sticky top-0 z-10">
        <div className="max-w-3xl mx-auto px-4 flex gap-1 pt-3">
          {TABS.map(t => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`px-4 py-2.5 rounded-t-lg text-sm font-semibold border-b-2 transition-colors
                ${tab === t.id
                  ? 'border-blue-600 text-blue-600 bg-blue-50'
                  : 'border-transparent text-gray-500 hover:text-gray-700'
                }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <div className="py-8">
        {tab === 'repair' && <RepairQuoteGenerator apiBase="" />}
        {tab === 'docs'   && <DocAnalyzer apiEndpoint="/api/analyze" title="Document Analyzer" />}
      </div>
    </div>
  );
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode><App /></React.StrictMode>
);
