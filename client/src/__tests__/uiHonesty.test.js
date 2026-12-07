import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatPeopleHeadline,
  getEffectiveThermalSummary,
  getTemperatureDisplay,
  getUncertaintyWarning,
  formatBoxConfidence,
  getDetectorSourceLabel
} from '../utils/thermalDisplay.js';

test('UI renders uncertainty range headline instead of single deceptive count', () => {
  const summary = getEffectiveThermalSummary({
    peopleSummary: {
      confirmed: 4,
      possible: 9,
      estimated_min: 4,
      estimated_max: 13,
      uncertainty: 'HIGH',
      detector: 'yolov8s-1234abcd',
      boxes: []
    },
    detectorMode: 'trained_detector',
    isEstimatedByLlm: false
  });

  assert.equal(formatPeopleHeadline(summary), '4 confirmed + 9 possible (est. 4 to 13)');
  assert.equal(
    getUncertaintyWarning(summary.uncertainty),
    'Image is crowded or low resolution. Verify manually before dispatching'
  );
  assert.equal(getDetectorSourceLabel({ detectorMode: 'trained_detector', isBaseline: true, peopleSummary: { detector: 'baseline-yolov8s-1234' } }), 'Detector: baseline-yolov8s-1234 (COCO baseline)');
});

test('UI hides fake LLM confidence scores and displays Not measurable for non-radiometric temperature', () => {
  const llmFallbackRecord = {
    detectorMode: 'llm_vision_median_fallback',
    isEstimatedByLlm: true,
    radiometric: false,
    temperatureSummary: { available: false }
  };

  assert.equal(getTemperatureDisplay(llmFallbackRecord).text, 'Not measurable from this image');
  assert.equal(formatBoxConfidence({ score: 0.95, tier: 'confirmed' }, llmFallbackRecord), 'Not calibrated (LLM estimate)');
  assert.equal(formatBoxConfidence({ score: 0.72, tier: 'confirmed' }, { detectorMode: 'trained_detector' }), '72%');
});

test('Human-reviewed counts supersede automated AI counts in display summary', () => {
  const reviewedRecord = {
    peopleSummary: { confirmed: 4, possible: 9, estimated_min: 4, estimated_max: 13, uncertainty: 'HIGH', boxes: [] },
    humanReview: { reviewed: true, confirmed: 11, possible: 2, estimated_min: 11, estimated_max: 13, boxes: [] }
  };

  const summary = getEffectiveThermalSummary(reviewedRecord);
  assert.equal(summary.humanReviewed, true);
  assert.equal(formatPeopleHeadline(summary), '11 confirmed + 2 possible (est. 11 to 13)');
});
