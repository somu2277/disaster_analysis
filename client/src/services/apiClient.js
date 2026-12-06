import axios from 'axios';

let apiUrl = import.meta.env.VITE_API_URL || 'https://disasteranalysis.onrender.com/api';
if (apiUrl && !apiUrl.endsWith('/api') && !apiUrl.includes('/api/')) {
  apiUrl = `${apiUrl.replace(/\/$/, '')}/api`;
}

export const API_BASE_URL = apiUrl;
export const SERVER_ORIGIN = apiUrl.replace(/\/api$/, '');

const apiClient = axios.create({
  baseURL: apiUrl,
  timeout: 25000 // Prevent infinite loading spinners on stalled requests
});

/**
 * Resolve a stored relative upload path into a full backend URL.
 */
export function resolveAssetUrl(path) {
  if (!path || typeof path !== 'string') return '';
  if (path.startsWith('http://') || path.startsWith('https://') || path.startsWith('blob:')) {
    return path;
  }
  const normalized = path.replace(/\\/g, '/').replace(/^\/+/, '');
  return `${SERVER_ORIGIN}/${normalized}`;
}

/**
 * Extract a clean user-facing error message from an Axios error.
 */
export function extractApiErrorMessage(err, fallback = 'Unable to complete request. Please try again.') {
  if (axios.isCancel(err) || err?.code === 'ERR_CANCELED') {
    return null;
  }
  if (err?.code === 'ECONNABORTED') {
    return 'Request timed out while waiting for the server. If the backend is waking up, please click Retry.';
  }
  if (err?.response?.data?.message) {
    return err.response.data.message;
  }
  if (!err?.response) {
    return 'Network error: unable to reach the analysis server. Please check your connection and try again.';
  }
  return fallback;
}

/**
 * Generate a unique idempotency key per analysis submission to prevent duplicate records on retries.
 */
export function createIdempotencyKey() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export default apiClient;
