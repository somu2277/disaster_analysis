import apiClient from './apiClient';

export const analyzeDamage = (formData, idempotencyKey, { forceReanalyze = false } = {}) =>
  apiClient.post('/damage/analyze', formData, {
    timeout: 90000,
    params: forceReanalyze ? { forceReanalyze: 'true' } : undefined,
    headers: {
      'Content-Type': 'multipart/form-data',
      ...(idempotencyKey && !forceReanalyze ? { 'Idempotency-Key': idempotencyKey } : {})
    }
  });

export const getLatestDamage = (signal) =>
  apiClient.get('/damage/latest', { signal });

export const getDamageHistory = (signal) =>
  apiClient.get('/damage/history', { signal });

export const getDamageAnalysis = (id, signal) =>
  apiClient.get(`/damage/${encodeURIComponent(id)}`, { signal });
