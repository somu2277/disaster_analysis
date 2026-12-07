import apiClient from './apiClient';

const POLL_INTERVAL_MS = 1800;
const MAX_JOB_WAIT_MS = 120000;

export const getThermalJobStatus = (jobId, signal) =>
  apiClient.get(`/thermal/jobs/${encodeURIComponent(jobId)}`, { signal });

export const analyzeThermal = async (
  formData,
  idempotencyKey,
  { forceReanalyze = false, useAsyncJob = true, signal } = {}
) => {
  const params = {};
  if (forceReanalyze) params.forceReanalyze = 'true';
  if (useAsyncJob) params.async = 'true';

  const response = await apiClient.post('/thermal/analyze', formData, {
    timeout: 90000,
    signal,
    params,
    headers: {
      'Content-Type': 'multipart/form-data',
      ...(idempotencyKey && !forceReanalyze ? { 'Idempotency-Key': idempotencyKey } : {})
    }
  });

  if (response.status === 202 && response.data?.jobId) {
    const jobId = response.data.jobId;
    const deadline = Date.now() + MAX_JOB_WAIT_MS;

    while (Date.now() < deadline) {
      if (signal?.aborted) {
        const cancelErr = new Error('Analysis polling aborted.');
        cancelErr.code = 'ERR_CANCELED';
        throw cancelErr;
      }
      await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
      const { data: job } = await getThermalJobStatus(jobId, signal);

      if (job?.status === 'completed' && job.result) {
        return { data: job.result };
      }
      if (job?.status === 'failed') {
        throw new Error(job.error || 'Thermal analysis job failed.');
      }
    }

    throw new Error('Thermal analysis timed out while polling background job status.');
  }

  return response;
};

export const saveThermalReview = (id, payload) =>
  apiClient.patch(`/thermal/${encodeURIComponent(id)}/review`, payload);

export const getLatestThermal = (signal) =>
  apiClient.get('/thermal/latest', { signal });

export const getThermalHistory = (signal) =>
  apiClient.get('/thermal/history', { signal });

export const getThermalAnalysis = (id, signal) =>
  apiClient.get(`/thermal/${encodeURIComponent(id)}`, { signal });
