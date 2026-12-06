import apiClient from './apiClient';

export const analyzeDamage = (formData, idempotencyKey) =>
  apiClient.post('/damage/analyze', formData, {
    timeout: 90000,
    headers: {
      'Content-Type': 'multipart/form-data',
      ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {})
    }
  });

export const getLatestDamage = (signal) =>
  apiClient.get('/damage/latest', { signal });

export const getDamageHistory = (signal) =>
  apiClient.get('/damage/history', { signal });

export const getDamageAnalysis = (id, signal) =>
  apiClient.get(`/damage/${encodeURIComponent(id)}`, { signal });
