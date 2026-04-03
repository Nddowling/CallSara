// Components
export { DocAnalyzer }        from './components/DocAnalyzer.jsx';
export { FileDropzone, FileQueueItem } from './components/FileDropzone.jsx';
export { AnalysisResult, BatchSummaryCard, ReviewAlert } from './components/AnalysisResult.jsx';

// Core (server-side only)
export { analyzeDocument, analyzeDocumentBatch } from './core/analyzeDocument.js';

// Utils
export { fileToBase64, fileToText, getFileCategory, isSupported, formatFileSize } from './utils/fileUtils.js';
export { TEMPLATES, TEMPLATE_LABELS, DEFAULT_PROMPT, SALES_QUOTE_PROMPT, INVOICE_PROMPT, PHOTO_PROMPT, ID_DOCUMENT_PROMPT } from './utils/promptTemplates.js';
