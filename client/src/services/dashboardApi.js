import apiClient from './apiClient';

export const getDashboardStats = (signal) =>
  apiClient.get('/dashboard/stats', { signal });

export const getDashboardLatest = (signal) =>
  apiClient.get('/dashboard/latest', { signal });
