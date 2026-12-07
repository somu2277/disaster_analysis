/**
 * Shared frontend presentation helpers enforcing UI honesty across Thermal and Damage modules.
 */

export function getEffectiveThermalSummary(record) {
  if (!record) {
    return {
      confirmed: 0,
      possible: 0,
      estimatedMin: 0,
      estimatedMax: 0,
      uncertainty: 'MEDIUM',
      uncertaintyReasons: [],
      detector: 'unknown',
      detectorMode: 'llm_vision_median_fallback',
      isEstimatedByLlm: true,
      isBaseline: false,
      isMocked: false,
      humanReviewed: false,
      activeBoxes: [],
      aiSummary: null
    };
  }

  const aiSummary = record.peopleSummary || {
    confirmed: record.peopleDetected ?? 0,
    possible: 0,
    estimated_min: record.peopleDetected ?? 0,
    estimated_max: record.peopleDetected ?? 0,
    boxes: [],
    uncertainty: 'HIGH',
    uncertaintyReasons: [],
    detector: record.metadata?.model || 'llm-median-fallback'
  };

  const humanReviewed = Boolean(record.humanReview?.reviewed);
  const confirmed = humanReviewed ? record.humanReview.confirmed ?? 0 : aiSummary.confirmed ?? 0;
  const possible = humanReviewed ? record.humanReview.possible ?? 0 : aiSummary.possible ?? 0;
  const estimatedMin = humanReviewed
    ? record.humanReview.estimated_min ?? confirmed
    : aiSummary.estimated_min ?? confirmed;
  const estimatedMax = humanReviewed
    ? record.humanReview.estimated_max ?? confirmed + possible
    : aiSummary.estimated_max ?? confirmed + possible;

  const activeBoxes = humanReviewed
    ? record.humanReview.boxes || []
    : aiSummary.boxes || [];

  return {
    confirmed,
    possible,
    estimatedMin,
    estimatedMax,
    uncertainty: aiSummary.uncertainty || 'MEDIUM',
    uncertaintyReasons: Array.isArray(aiSummary.uncertaintyReasons) ? aiSummary.uncertaintyReasons : [],
    detector: aiSummary.detector || 'llm-median-fallback',
    detectorMode: record.detectorMode || 'llm_vision_median_fallback',
    isEstimatedByLlm: record.isEstimatedByLlm !== undefined ? Boolean(record.isEstimatedByLlm) : true,
    isBaseline: Boolean(record.isBaseline),
    isMocked: Boolean(record.isMocked),
    humanReviewed,
    activeBoxes,
    aiSummary
  };
}

export function formatPeopleHeadline(summary) {
  if (!summary) return '0 confirmed + 0 possible (est. 0 to 0)';
  return `${summary.confirmed} confirmed + ${summary.possible} possible (est. ${summary.estimatedMin} to ${summary.estimatedMax})`;
}

export function getTemperatureDisplay(record) {
  if (record?.radiometric && record?.temperatureSummary?.available) {
    return {
      measurable: true,
      text: `${record.temperatureSummary.min}°C – ${record.temperatureSummary.max}°C`
    };
  }
  return {
    measurable: false,
    text: 'Not measurable from this image'
  };
}

export function getUncertaintyWarning(uncertainty) {
  const level = String(uncertainty || '').toUpperCase();
  if (level === 'HIGH' || level === 'MEDIUM') {
    return 'Image is crowded or low resolution. Verify manually before dispatching';
  }
  return null;
}

export function getDetectorSourceLabel(record) {
  const detector = record?.peopleSummary?.detector || 'llm-median-fallback';
  if (record?.detectorMode === 'trained_detector') {
    const tag = record?.isBaseline ? 'COCO baseline' : 'thermal fine-tuned';
    return `Detector: ${detector} (${tag})`;
  }
  return `Estimated by AI vision model, may vary (${detector})`;
}

export function formatBoxConfidence(box, record) {
  if (box?.tier === 'manual') {
    return 'Human verified';
  }
  if (record?.detectorMode === 'trained_detector' && typeof box?.score === 'number') {
    return `${Math.round(box.score * 100)}%`;
  }
  return 'Not calibrated (LLM estimate)';
}
