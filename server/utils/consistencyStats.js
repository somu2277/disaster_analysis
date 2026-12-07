/**
 * Statistical helpers for multi-run self-consistency aggregation (Phase B3).
 */

/**
 * Compute the median of a numeric array. Returns 0 for empty input.
 */
function median(values = []) {
  const clean = values.map(Number).filter(Number.isFinite).sort((a, b) => a - b);
  if (clean.length === 0) return 0;
  const mid = Math.floor(clean.length / 2);
  if (clean.length % 2 === 1) return clean[mid];
  return Number(((clean[mid - 1] + clean[mid]) / 2).toFixed(2));
}

/**
 * Compute arithmetic mean and sample/population standard deviation.
 */
function summarizeRuns(counts = []) {
  const clean = counts.map(Number).filter(Number.isFinite);
  if (clean.length === 0) {
    return {
      runs: [],
      count: 0,
      median: 0,
      mean: 0,
      min: 0,
      max: 0,
      spread: 0,
      stdDev: 0,
      agreementScore: 1,
      lowConfidence: false
    };
  }

  const sum = clean.reduce((acc, v) => acc + v, 0);
  const mean = sum / clean.length;
  const med = median(clean);
  const min = Math.min(...clean);
  const max = Math.max(...clean);
  const spread = max - min;

  // Population standard deviation across the N consistency trials
  const variance = clean.reduce((acc, v) => acc + (v - mean) ** 2, 0) / clean.length;
  const stdDev = Number(Math.sqrt(variance).toFixed(3));

  // Mode frequency ratio as agreement score [0..1]
  const freq = new Map();
  for (const val of clean) {
    freq.set(val, (freq.get(val) || 0) + 1);
  }
  const topFreq = Math.max(...freq.values());
  const agreementScore = Number((topFreq / clean.length).toFixed(3));

  const lowConfidence = spread > 2 || stdDev > 1;

  return {
    runs: clean,
    count: clean.length,
    median: med,
    mean: Number(mean.toFixed(3)),
    min,
    max,
    spread,
    stdDev,
    agreementScore,
    lowConfidence
  };
}

module.exports = {
  median,
  summarizeRuns
};
