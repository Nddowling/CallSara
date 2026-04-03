import { useRef, useState } from 'react';
import { isSupported, formatFileSize, SUPPORTED_TYPES } from '../utils/fileUtils.js';

const ACCEPTED = [
  ...SUPPORTED_TYPES.image.map(e => `.${e}`),
  ...SUPPORTED_TYPES.pdf.map(e => `.${e}`),
  ...SUPPORTED_TYPES.text.map(e => `.${e}`),
].join(',');

export function FileDropzone({ onFilesAdded, disabled }) {
  const inputRef = useRef(null);
  const [dragging, setDragging] = useState(false);

  function handleFiles(fileList) {
    const valid   = [];
    const invalid = [];
    Array.from(fileList).forEach(f => {
      isSupported(f.name) ? valid.push(f) : invalid.push(f.name);
    });
    if (invalid.length) alert(`Unsupported file types skipped:\n${invalid.join(', ')}`);
    if (valid.length)   onFilesAdded(valid);
  }

  function onDrop(e) {
    e.preventDefault();
    setDragging(false);
    if (!disabled) handleFiles(e.dataTransfer.files);
  }

  return (
    <div
      onClick={() => !disabled && inputRef.current?.click()}
      onDragOver={e => { e.preventDefault(); if (!disabled) setDragging(true); }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
      className={`
        border-2 border-dashed rounded-xl p-10 text-center cursor-pointer transition-colors select-none
        ${dragging   ? 'border-blue-500 bg-blue-50'   : 'border-gray-300 hover:border-blue-400 hover:bg-gray-50'}
        ${disabled   ? 'opacity-50 cursor-not-allowed' : ''}
      `}
    >
      <input
        ref={inputRef}
        type="file"
        multiple
        accept={ACCEPTED}
        className="hidden"
        onChange={e => handleFiles(e.target.files)}
      />
      <div className="flex flex-col items-center gap-2">
        <svg className="w-12 h-12 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
            d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
        </svg>
        <p className="text-gray-600 font-medium">Drop files here or click to browse</p>
        <p className="text-gray-400 text-sm">
          Images (JPG, PNG, WEBP, GIF) · PDFs · Text/CSV
        </p>
      </div>
    </div>
  );
}

export function FileQueueItem({ file, status, onRemove }) {
  const sizeLabel = formatFileSize(file.size);
  const ext = file.name.split('.').pop().toLowerCase();
  const isImage = SUPPORTED_TYPES.image.includes(ext);

  const statusColors = {
    pending:    'text-gray-400',
    analyzing:  'text-blue-500',
    done:       'text-green-500',
    error:      'text-red-500',
  };

  const statusLabels = {
    pending:   'Pending',
    analyzing: 'Analyzing…',
    done:      'Done',
    error:     'Error',
  };

  return (
    <div className="flex items-center gap-3 p-3 bg-white border border-gray-100 rounded-lg shadow-sm">
      <div className="w-9 h-9 rounded-lg bg-gray-100 flex items-center justify-center flex-shrink-0 text-xs font-bold text-gray-500 uppercase">
        {isImage ? '🖼' : ext}
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium text-gray-800 truncate">{file.name}</p>
        <p className="text-xs text-gray-400">{sizeLabel}</p>
      </div>
      <span className={`text-xs font-semibold ${statusColors[status] || statusColors.pending}`}>
        {statusLabels[status] || 'Pending'}
      </span>
      {status === 'pending' && (
        <button onClick={() => onRemove(file)} className="text-gray-300 hover:text-red-400 transition-colors ml-1">
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      )}
    </div>
  );
}
