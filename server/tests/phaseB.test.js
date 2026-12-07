const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { computeFilesHash } = require('../utils/analysisLookup');
const { summarizeRuns } = require('../utils/consistencyStats');
const {
  computeThermalPriority,
  validateDescriptionNumbers,
  buildDeterministicThermalSummary,
  normalizeAndValidateDamage,
  validateDamageConsistency
} = require('../utils/priorityRules');
const ThermalAnalysis = require('../models/ThermalAnalysis');
const thermalController = require('../controllers/thermalController');
const { getConsistencyRunCount } = require('../services/thermalDetectorService');
const { clampNumber } = require('../services/groqFallbackService');
const { createAnalysisJob, updateAnalysisJob, getAnalysisJob } = require('../utils/analysisJobs');

/**
 * Exact replica of legacy damage normalizer before Phase B5 fix for reproduction testing (Item 4).
 */
function legacyNormalizeDamageBug(source) {
  const overallDamageRate = clampNumber(source.overallDamageRate, 0, 100, 0);
  const severityLevel = String(source.severityLevel || 'NO DAMAGE').toUpperCase();
  const damageClassification = String(source.damageClassification || 'NO VISIBLE DAMAGE');
  return {
    totalBuildings: source.totalBuildings,
    damagedBuildings: source.damagedBuildings,
    overallDamageRate,
    severityLevel,
    damageClassification,
    buildings: [{ damageRate: clampNumber(source.overallDamageRate, 0, 100, 0) }]
  };
}

test('B1/B8: computeFilesHash returns identical SHA-256 for identical upload bytes and distinct hashes by type or file order', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-disaster-hash-'));
  const fileA = path.join(tmpDir, 'a.bin');
  const fileB = path.join(tmpDir, 'b.bin');
  fs.writeFileSync(fileA, Buffer.from('thermal-frame-bytes-A'));
  fs.writeFileSync(fileB, Buffer.from('damage-frame-bytes-B'));

  try {
    const h1 = computeFilesHash([fileA], 'thermal|v3-recall');
    const h2 = computeFilesHash([fileA], 'thermal|v3-recall');
    const hDiffScope = computeFilesHash([fileA], 'damage|v3-recall');
    const pairAB = computeFilesHash([fileA, fileB], 'damage|v3-recall');
    const pairBA = computeFilesHash([fileB, fileA], 'damage|v3-recall');

    assert.equal(h1, h2);
    assert.notEqual(h1, hDiffScope);
    assert.notEqual(pairAB, pairBA);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('B6: computeThermalPriority uses estimated_max and NEVER returns LOW when uncertainty is HIGH', () => {
  for (const estMax of [0, 1, 2, 3, 5, 13, 20]) {
    const priority = computeThermalPriority({
      confirmed: Math.min(1, estMax),
      possible: Math.max(0, estMax - 1),
      estimatedMin: Math.min(1, estMax),
      estimatedMax: estMax,
      uncertainty: 'HIGH'
    });
    assert.notEqual(priority, 'LOW', `HIGH uncertainty with estimated_max=${estMax} must not be LOW`);
  }

  assert.equal(
    computeThermalPriority({ confirmed: 4, possible: 9, estimatedMin: 4, estimatedMax: 13, uncertainty: 'HIGH' }),
    'CRITICAL'
  );
  assert.equal(
    computeThermalPriority({ confirmed: 1, possible: 0, estimatedMin: 1, estimatedMax: 1, uncertainty: 'LOW' }),
    'LOW'
  );
});

test('B5 Damage: normalizeAndValidateDamage fixes 0..1 fraction bugs and rejects contradictory labels', () => {
  // Simulate an LLM emitting 0.95 (0..1 scale) paired with SEVERE + CRITICAL
  const fixedFromFraction = normalizeAndValidateDamage({
    totalBuildings: 1,
    damagedBuildings: 1,
    overallDamageRate: 0.95,
    severityLevel: 'CRITICAL',
    damageClassification: 'SEVERE STRUCTURAL DAMAGE',
    buildings: [
      { buildingId: 1, damageLevel: 'HIGH', damageRate: 0.95, confidence: 0.9, reason: 'Collapsed roof.' }
    ]
  });

  assert.equal(fixedFromFraction.overallDamageRate, 95);
  assert.equal(fixedFromFraction.severityLevel, 'CRITICAL');
  assert.equal(fixedFromFraction.damageClassification, 'SEVERE STRUCTURAL DAMAGE');

  // Genuine 1% visual damage must NOT produce SEVERE STRUCTURAL DAMAGE or CRITICAL
  const lowActual = normalizeAndValidateDamage({
    totalBuildings: 1,
    damagedBuildings: 1,
    overallDamageRate: 1,
    severityLevel: 'CRITICAL',
    damageClassification: 'SEVERE STRUCTURAL DAMAGE',
    buildings: [
      { buildingId: 1, damageLevel: 'NO DAMAGE', damageRate: 1, confidence: 0.8, reason: 'Minor scuff.' }
    ]
  });

  assert.equal(lowActual.overallDamageRate, 1);
  assert.equal(lowActual.severityLevel, 'NO DAMAGE');
  assert.equal(lowActual.damageClassification, 'NO VISIBLE DAMAGE');

  assert.throws(() =>
    validateDamageConsistency({
      totalBuildings: 1,
      damagedBuildings: 1,
      overallDamageRate: 1,
      severityLevel: 'CRITICAL',
      damageClassification: 'SEVERE STRUCTURAL DAMAGE',
      buildings: [{ damageRate: 1 }]
    })
  );
});

test('B7: validateDescriptionNumbers blocks invented LLM numbers and triggers deterministic template', () => {
  const detectorJson = {
    confirmed: 4,
    possible: 9,
    estimated_min: 4,
    estimated_max: 13,
    uncertainty: 'HIGH',
    detector: 'yolov8s-abc12345',
    detectorMode: 'trained_detector',
    radiometric: false
  };

  const hallucinated = validateDescriptionNumbers(
    'There are 3 prominent figures and temperature reached 38.4 degrees.',
    detectorJson
  );
  assert.equal(hallucinated.valid, false);
  assert.deepEqual(hallucinated.unexpectedNumbers, ['3', '38.4']);

  const grounded = validateDescriptionNumbers(
    'Scan identified 4 confirmed and 9 possible detections (range 4 to 13). Manual verification advised.',
    detectorJson
  );
  assert.equal(grounded.valid, true);

  const safeText = buildDeterministicThermalSummary(detectorJson);
  assert.match(safeText, /4 confirmed and 9 possible/);
  assert.match(safeText, /4 to 13/);
});

test('B3: summarizeRuns calculates median, spread, stdDev, agreement, and lowConfidence flag', () => {
  const noisy = summarizeRuns([6, 6, 6, 15, 12]);
  assert.equal(noisy.median, 6);
  assert.equal(noisy.min, 6);
  assert.equal(noisy.max, 15);
  assert.equal(noisy.spread, 9);
  assert.equal(noisy.agreementScore, 0.6);
  assert.equal(noisy.lowConfidence, true);

  const stable = summarizeRuns([4, 4, 4, 4, 4]);
  assert.equal(stable.median, 4);
  assert.equal(stable.stdDev, 0);
  assert.equal(stable.lowConfidence, false);
});

test('B1/B8 Controller Cache: uploading identical file bytes returns cached=true without re-running analysis', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-disaster-ctrl-'));
  const imgFile = path.join(tmpDir, 'sample.jpg');
  fs.writeFileSync(imgFile, Buffer.from('same-thermal-image-payload'));

  const originalFindOne = ThermalAnalysis.findOne;
  let capturedStatus = null;
  let capturedBody = null;

  ThermalAnalysis.findOne = () => ({
    sort: async () => ({
      _id: '507f1f77bcf86cd799439011',
      analysisId: 'THM-20261207-CACHED1',
      version: 1,
      imagePath: 'uploads/sample.jpg',
      peopleDetected: 13,
      peopleSummary: {
        confirmed: 4,
        possible: 9,
        estimated_min: 4,
        estimated_max: 13,
        uncertainty: 'HIGH',
        boxes: [],
        detector: 'yolov8s-test'
      },
      detectorMode: 'trained_detector',
      isEstimatedByLlm: false,
      radiometric: false,
      riskLevel: 'CRITICAL',
      aiExplanation: '4 confirmed and 9 possible (4 to 13).',
      createdAt: new Date()
    })
  });

  const req = {
    file: { path: imgFile, filename: 'sample.jpg', originalname: 'sample.jpg', size: 26, mimetype: 'image/jpeg' },
    query: {},
    body: {},
    get: () => ''
  };
  const res = {
    status(code) {
      capturedStatus = code;
      return this;
    },
    json(payload) {
      capturedBody = payload;
      return this;
    }
  };

  try {
    await thermalController.analyzeThermalImage(req, res, (err) => {
      throw err;
    });
    assert.equal(capturedStatus, 200);
    assert.equal(capturedBody.cached, true);
    assert.equal(capturedBody.peopleSummary.confirmed, 4);
    assert.equal(capturedBody.peopleSummary.estimated_max, 13);
    assert.equal(capturedBody.temperatureSummary.message, 'Not measurable from this image');
  } finally {
    ThermalAnalysis.findOne = originalFindOne;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Item 4 Reproduction: "SEVERE", "CRITICAL", 1/1 damaged, rate 0.95 FAILED legacy code path and PASSES now', () => {
  const buggyInput = {
    totalBuildings: 1,
    damagedBuildings: 1,
    overallDamageRate: 0.95,
    severityLevel: 'CRITICAL',
    damageClassification: 'SEVERE STRUCTURAL DAMAGE',
    buildings: [
      { buildingId: 1, damageLevel: 'HIGH', damageRate: 0.95, confidence: 0.9, reason: 'Structural failure.' }
    ]
  };

  // Legacy path keeps 0.95 (which displays as Math.round(0.95) === 1%) -> fails consistency validator
  const legacyResult = legacyNormalizeDamageBug(buggyInput);
  assert.equal(Math.round(legacyResult.overallDamageRate), 1);
  assert.throws(() => validateDamageConsistency(legacyResult), /Contradictory damage state/);

  // Fixed single-source-of-truth path scales and validates cleanly
  const fixedResult = normalizeAndValidateDamage(buggyInput);
  assert.equal(Math.round(fixedResult.overallDamageRate), 95);
  assert.equal(fixedResult.severityLevel, 'CRITICAL');
  assert.equal(fixedResult.damageClassification, 'SEVERE STRUCTURAL DAMAGE');
  assert.equal(validateDamageConsistency(fixedResult), true);
});

test('Item 6 Spec: CONSISTENCY_RUNS defaults to 3 parallel calls and supports job-id + polling state', () => {
  const prevEnv = process.env.CONSISTENCY_RUNS;
  delete process.env.CONSISTENCY_RUNS;
  try {
    assert.equal(getConsistencyRunCount(), 3);
  } finally {
    if (prevEnv !== undefined) {
      process.env.CONSISTENCY_RUNS = prevEnv;
    }
  }

  const job = createAnalysisJob('thermal');
  assert.equal(job.status, 'processing');
  assert.match(job.jobId, /^job_/);
  updateAnalysisJob(job.jobId, { status: 'completed', stage: 'completed', result: { ok: true } });
  const fetched = getAnalysisJob(job.jobId);
  assert.equal(fetched.status, 'completed');
  assert.deepEqual(fetched.result, { ok: true });
});
