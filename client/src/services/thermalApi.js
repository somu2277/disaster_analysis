import apiClient from './apiClient';

export const analyzeThermal = (formData, idempotencyKey) =>
  apiClient.post('/thermal/analyze', formData, {
    timeout: 90000,
    headers: {
      'Content-Type': 'multipart/form-data',
      ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {})
    }
  });

export const getLatestThermal = (signal) =>
  apiClient.get('/thermal/latest', { signal });

export const getThermalHistory = (signal) =>
  apiClient.get('/thermal/history', { signal });

export const getThermalAnalysis = (id, signal) =>
  apiClient.get(`/thermal/${encodeURIComponent(id)}`, { signal });
