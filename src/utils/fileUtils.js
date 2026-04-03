/**
 * fileUtils.js
 * Utilities for reading, typing, and converting uploaded files.
 */

export const SUPPORTED_TYPES = {
  image: ['jpg', 'jpeg', 'png', 'gif', 'webp'],
  pdf:   ['pdf'],
  text:  ['txt', 'csv', 'json', 'md'],
};

export const MEDIA_TYPES = {
  jpg:  'image/jpeg',
  jpeg: 'image/jpeg',
  png:  'image/png',
  gif:  'image/gif',
  webp: 'image/webp',
  pdf:  'application/pdf',
};

export function getFileExtension(filename) {
  return filename.split('.').pop().toLowerCase();
}

export function getFileCategory(filename) {
  const ext = getFileExtension(filename);
  if (SUPPORTED_TYPES.image.includes(ext)) return 'image';
  if (SUPPORTED_TYPES.pdf.includes(ext))   return 'pdf';
  if (SUPPORTED_TYPES.text.includes(ext))  return 'text';
  return 'unsupported';
}

export function isSupported(filename) {
  return getFileCategory(filename) !== 'unsupported';
}

/**
 * Converts a File object to a base64 string (data stripped — just the raw base64).
 */
export function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload  = () => resolve(reader.result.split(',')[1]); // strip data:...;base64,
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

/**
 * Converts a File object to plain text (for txt/csv/json).
 */
export function fileToText(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload  = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsText(file);
  });
}

export function formatFileSize(bytes) {
  if (bytes < 1024)        return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}
