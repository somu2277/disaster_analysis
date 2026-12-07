const crypto = require('crypto');

const JOB_TTL_MS = 30 * 60 * 1000;
const jobs = new Map();

/**
 * Remove expired background analysis jobs older than 30 minutes.
 */
function pruneExpiredJobs() {
  const cutoff = Date.now() - JOB_TTL_MS;
  for (const [jobId, job] of jobs.entries()) {
    if (job.updatedAtMs < cutoff) {
      jobs.delete(jobId);
    }
  }
}

/**
 * Create a new background analysis job entry and return its state.
 */
function createAnalysisJob(type = 'thermal') {
  pruneExpiredJobs();
  const jobId = `job_${crypto.randomUUID()}`;
  const now = Date.now();
  const job = {
    jobId,
    type,
    status: 'processing',
    stage: 'queued',
    result: null,
    error: null,
    createdAt: new Date(now).toISOString(),
    updatedAt: new Date(now).toISOString(),
    updatedAtMs: now
  };
  jobs.set(jobId, job);
  return job;
}

/**
 * Update status/stage/result for an existing background job.
 */
function updateAnalysisJob(jobId, patch = {}) {
  const job = jobs.get(jobId);
  if (!job) return null;
  const now = Date.now();
  Object.assign(job, patch, {
    updatedAt: new Date(now).toISOString(),
    updatedAtMs: now
  });
  return job;
}

/**
 * Retrieve a public view of a background job by jobId.
 */
function getAnalysisJob(jobId) {
  pruneExpiredJobs();
  const job = jobs.get(jobId);
  if (!job) return null;
  return {
    jobId: job.jobId,
    type: job.type,
    status: job.status,
    stage: job.stage,
    result: job.result,
    error: job.error,
    createdAt: job.createdAt,
    updatedAt: job.updatedAt
  };
}

module.exports = {
  createAnalysisJob,
  updateAnalysisJob,
  getAnalysisJob
};
