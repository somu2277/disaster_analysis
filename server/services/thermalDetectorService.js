/**
 * Thermal analysis orchestrator integrating:
 *  - Mode A (Preferred): External Python PyTorch YOLOv8 detector (DETECTOR_SERVICE_URL)
 *      + LLM constrained strictly to 2-3 sentence JSON-grounded description.
 *  - Mode B (Fallback when Python service is unavailable): N-run LLM self-consistency
 *      with median, min/max, stdDev, agreement score, honest uncertainty escalation,
 *      and zero invented detector probabilities.
 */

const fs = require('fs');
const path = require('path');
const { GoogleGenAI, Type } = require('@google/genai');
const geminiThermalService = require('./geminiThermalService');
const {
  DETERMINISTIC_SEED,
  parseJsonResponse,
  normalizeStringList
} = require('./groqFallbackService');
const {
  computeThermalPriority,
  validateDescriptionNumbers,
  buildDeterministicThermalSummary
} = require('../utils/priorityRules');
const { summarizeRuns } = require('../utils/consistencyStats');

const DETECTOR_TIMEOUT_MS = 35000;
const GROQ_TEXT_URL = 'https://api.groq.com/openai/v1/chat/completions';

function getConsistencyRunCount() {
  const parsed = Number.parseInt(process.env.CONSISTENCY_RUNS || '3', 10);
  if (!Number.isFinite(parsed) || parsed < 1) return 3;
  return Math.min(parsed, 7);
}

/**
 * Call external Python FastAPI YOLOv8 detector service when DETECTOR_SERVICE_URL is configured.
 */
async function callPythonDetector(imagePath) {
  const baseUrl = (process.env.DETECTOR_SERVICE_URL || '').trim().replace(/\/$/, '');
  if (!baseUrl) {
    return null;
  }

  const fileBuffer = await fs.promises.readFile(imagePath);
  const ext = path.extname(imagePath || '').toLowerCase();
  const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';

  const formData = new FormData();
  const blob = new Blob([fileBuffer], { type: mime });
  formData.append('image', blob, path.basename(imagePath));

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), DETECTOR_TIMEOUT_MS);

  try {
    const response = await fetch(`${baseUrl}/detect/people?tiled=true&tta=true`, {
      method: 'POST',
      body: formData,
      signal: controller.signal
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      throw new Error(`Detector HTTP ${response.status}: ${errText || 'request failed'}`);
    }

    const payload = await response.json();
    if (!payload || !payload.people || !Array.isArray(payload.people.boxes)) {
      throw new Error('Detector returned invalid people/boxes schema.');
    }
    return payload;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Ask Gemini/Groq (temperature 0) strictly for a 2-3 sentence description + recommendations
 * based ONLY on the verified detector JSON. Never passes raw guessing freedom.
 */
async function summarizeDetectorOutputWithLlm(detectorJson) {
  const prompt = [
    'Write 2 to 3 concise sentences summarizing this disaster thermal detection JSON for emergency responders, plus up to 4 operational recommendations.',
    'STRICT RULES:',
    '1. ONLY cite numbers that explicitly appear in the JSON below (confirmed, possible, estimated_min, estimated_max). Never invent any other number, count, percentage, or temperature.',
    '2. Do NOT change the detector counts or add confidence numbers.',
    '3. If radiometric is false, explicitly state that temperature is not measurable from this colour-mapped image.',
    '',
    `DETECTOR JSON: ${JSON.stringify(detectorJson)}`
  ].join('\n');

  const summarySchema = {
    type: Type.OBJECT,
    properties: {
      description: { type: Type.STRING },
      recommendations: { type: Type.ARRAY, items: { type: Type.STRING } }
    },
    required: ['description', 'recommendations']
  };

  if (process.env.GEMINI_API_KEY) {
    try {
      const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
      const res = await ai.models.generateContent({
        model,
        contents: [prompt],
        config: {
          temperature: 0,
          topP: 1,
          seed: DETERMINISTIC_SEED,
          responseMimeType: 'application/json',
          responseSchema: summarySchema
        }
      });
      const parsed = parseJsonResponse(res.text);
      return {
        description: parsed?.description || '',
        recommendations: normalizeStringList(parsed?.recommendations, 4),
        model,
        provider: 'gemini'
      };
    } catch (err) {
      console.warn('Gemini summary fallback to Groq/template:', err.message);
    }
  }

  if (process.env.GROQ_API_KEY) {
    try {
      const groqModel = process.env.GROQ_TEXT_MODEL || process.env.GROQ_VISION_MODEL || 'qwen/qwen3.8-27b';
      const response = await fetch(GROQ_TEXT_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.GROQ_API_KEY}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          model: groqModel,
          temperature: 0,
          top_p: 1,
          max_tokens: 512,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: 'Respond strictly with JSON {"description": string, "recommendations": string[]}.' },
            { role: 'user', content: prompt }
          ]
        })
      });
      if (response.ok) {
        const data = await response.json();
        const content = data?.choices?.[0]?.message?.content;
        const parsed = parseJsonResponse(content);
        return {
          description: parsed?.description || '',
          recommendations: normalizeStringList(parsed?.recommendations, 4),
          model: groqModel,
          provider: 'groq'
        };
      }
    } catch (err) {
      console.warn('Groq narrative summary fallback to deterministic template:', err.message);
    }
  }

  return null;
}

/**
 * Run validated thermal analysis (Mode A: trained Python detector -> Mode B: N-run LLM median fallback).
 */
async function analyzeThermalPipeline(imagePath) {
  const startedAt = Date.now();
  let detectorPayload = null;
  let detectorError = null;

  if (process.env.DETECTOR_SERVICE_URL) {
    try {
      detectorPayload = await callPythonDetector(imagePath);
    } catch (err) {
      detectorError = err.message;
      console.warn('External Python YOLOv8 detector unavailable, using LLM-median fallback:', err.message);
    }
  }

  // MODE A: Authentic PyTorch YOLOv8 Detector
  if (detectorPayload) {
    const p = detectorPayload.people;
    const confirmed = Math.max(0, Number(p.confirmed) || 0);
    const possible = Math.max(0, Number(p.possible) || 0);
    const estMin = Number.isFinite(Number(p.estimated_min)) ? Number(p.estimated_min) : confirmed;
    const estMax = Number.isFinite(Number(p.estimated_max)) ? Number(p.estimated_max) : confirmed + possible;
    const uncertainty = ['LOW', 'MEDIUM', 'HIGH'].includes(p.uncertainty) ? p.uncertainty : 'MEDIUM';
    const radiometric = Boolean(detectorPayload.radiometric);

    const priority = computeThermalPriority({
      confirmed,
      possible,
      estimatedMin: estMin,
      estimatedMax: estMax,
      uncertainty
    });

    const summaryInput = {
      confirmed,
      possible,
      estimated_min: estMin,
      estimated_max: estMax,
      uncertainty,
      detector: p.detector,
      detectorMode: 'trained_detector',
      radiometric
    };

    const llmNarrative = await summarizeDetectorOutputWithLlm(summaryInput);
    const check = llmNarrative
      ? validateDescriptionNumbers(llmNarrative.description, summaryInput)
      : { valid: false, unexpectedNumbers: ['unavailable'] };

    const safeSummary = buildDeterministicThermalSummary(summaryInput);
    const aiExplanation = check.valid ? llmNarrative.description : safeSummary;

    const peopleList = p.boxes.map((box, index) => ({
      id: index + 1,
      temperature: null,
      temperatureAvailable: false,
      status: box.tier === 'confirmed' ? 'detected' : 'possible',
      confidence: typeof box.score === 'number' ? box.score : null,
      scoreIsDetectorProbability: true,
      tier: box.tier,
      bbox: box.bbox,
      bboxNorm: box.bbox_norm,
      bodyRegion: 'full-body detection',
      explanation: `YOLOv8 ${box.tier} person detection (detector score ${(Number(box.score || 0) * 100).toFixed(1)}%).`
    }));

    const defaultRecs =
      uncertainty === 'HIGH' || uncertainty === 'MEDIUM'
        ? [
            'Manually review numbered dashed boxes ("possible" detections) before dispatching rescue teams.',
            'Treat upper-bound estimate as minimum staging capacity until visual verification completes.'
          ]
        : ['Confirm clear visual access paths around detected individuals.', 'Verify thermal equipment calibration if spot temperatures are needed.'];

    return {
      peopleDetected: estMax,
      people: peopleList,
      overallStatus: uncertainty === 'LOW' ? 'detected' : 'verify_manually',
      riskLevel: priority,
      confidenceScore: null, // Never aggregate fake single-number headline; per-box detector scores are in boxes[]
      aiExplanation,
      recommendations:
        llmNarrative?.recommendations?.length > 0 ? llmNarrative.recommendations : defaultRecs,
      radiometric,
      detectorMode: 'trained_detector',
      isBaseline: Boolean(p.is_baseline),
      isEstimatedByLlm: false,
      isMocked: Boolean(detectorPayload.is_mocked),
      peopleSummary: {
        confirmed,
        possible,
        estimated_min: estMin,
        estimated_max: estMax,
        boxes: p.boxes,
        uncertainty,
        uncertaintyReasons: Array.isArray(p.uncertainty_reasons) ? p.uncertainty_reasons : [],
        detector: p.detector,
        tta: Boolean(p.tta),
        tiled: Boolean(p.tiled),
        clahe: Boolean(p.clahe),
        imageWidth: p.image_width || null,
        imageHeight: p.image_height || null
      },
      consistency: {
        runs: [estMax],
        median: estMax,
        min: estMin,
        max: estMax,
        stdDev: 0,
        agreementScore: 1,
        lowConfidence: uncertainty === 'HIGH',
        apiCallsUsed: 1 + (llmNarrative ? 1 : 0)
      },
      descriptionValidation: {
        validatedByTemplate: !check.valid,
        rejectedUnexpectedNumbers: check.valid ? [] : check.unexpectedNumbers
      },
      _meta: {
        provider: 'vision-service',
        model: p.detector || 'yolov8s',
        processingTimeMs: Date.now() - startedAt
      }
    };
  }

  // MODE B: Labelled LLM Self-Consistency Fallback (runs N=3 in PARALLEL by default)
  const runCount = getConsistencyRunCount();
  const runResults = await Promise.all(
    Array.from({ length: runCount }, () => geminiThermalService.analyzeThermal(imagePath))
  );

  const rawCounts = runResults.map((r) => Number(r.peopleDetected) || 0);
  const stats = summarizeRuns(rawCounts);

  // Choose representative run closest to median
  const medianInt = Math.round(stats.median);
  let representative = runResults[0];
  let bestDist = Infinity;
  for (const r of runResults) {
    const dist = Math.abs((Number(r.peopleDetected) || 0) - stats.median);
    if (dist < bestDist) {
      bestDist = dist;
      representative = r;
    }
  }

  const confirmed = medianInt;
  const estMin = Math.min(medianInt, stats.max);
  const estMax = Math.max(estMin, stats.max);
  const possible = Math.max(0, estMax - confirmed);

  // LLM boxless counts never claim LOW uncertainty because small background figures can be missed
  const uncertainty = stats.lowConfidence ? 'HIGH' : 'MEDIUM';
  const uncertaintyReasons = [];
  if (stats.lowConfidence) {
    uncertaintyReasons.push(
      `Self-consistency spread is large across ${stats.count} runs (min=${stats.min}, max=${stats.max}, std=${stats.stdDev}).`
    );
  }
  if (detectorError) {
    uncertaintyReasons.push(`Python YOLOv8 detector unavailable (${detectorError}); showing AI vision estimate.`);
  } else {
    uncertaintyReasons.push('Estimated by AI vision model without bounding-box object detector (may vary).');
  }

  const hasDistress = runResults.some((r) =>
    Array.isArray(r.people) && r.people.some((p) => p.status === 'attention' || p.status === 'elevated')
  );

  const priority = computeThermalPriority({
    confirmed,
    possible,
    estimatedMin: estMin,
    estimatedMax: estMax,
    uncertainty,
    hasDistress
  });

  // Never display LLM-invented probabilities or fake temperatures for non-radiometric uploads
  const sanitizedPeople = (representative.people || []).map((person, index) => ({
    id: person.id || index + 1,
    temperature: null,
    temperatureAvailable: false,
    status: person.status || 'unknown',
    confidence: null,
    scoreIsDetectorProbability: false,
    bodyRegion: person.bodyRegion || 'visible silhouette',
    explanation: person.explanation || 'AI vision estimate (no calibrated bounding box).'
  }));

  const summaryInput = {
    confirmed,
    possible,
    estimated_min: estMin,
    estimated_max: estMax,
    uncertainty,
    detector: 'llm-median-fallback',
    detectorMode: 'llm_vision_median_fallback',
    radiometric: false
  };

  const numberCheck = validateDescriptionNumbers(representative.aiExplanation, summaryInput);
  const safeFallbackSummary = buildDeterministicThermalSummary(summaryInput);
  const aiExplanation = numberCheck.valid ? representative.aiExplanation : safeFallbackSummary;

  return {
    peopleDetected: estMax,
    people: sanitizedPeople,
    overallStatus: uncertainty === 'HIGH' ? 'low_confidence_verify' : 'estimated_verify',
    riskLevel: priority,
    confidenceScore: null, // Explicitly withhold LLM-invented probabilities
    aiExplanation,
    recommendations: representative.recommendations?.length
      ? representative.recommendations
      : ['Verify crowd count manually before dispatch; AI vision estimates omit small background figures.'],
    radiometric: false,
    detectorMode: 'llm_vision_median_fallback',
    isBaseline: false,
    isEstimatedByLlm: true,
    isMocked: false,
    peopleSummary: {
      confirmed,
      possible,
      estimated_min: estMin,
      estimated_max: estMax,
      boxes: [],
      uncertainty,
      uncertaintyReasons,
      detector: 'llm-median-fallback',
      tta: false,
      tiled: false,
      clahe: false,
      imageWidth: null,
      imageHeight: null
    },
    consistency: {
      runs: stats.runs,
      median: stats.median,
      min: stats.min,
      max: stats.max,
      stdDev: stats.stdDev,
      agreementScore: stats.agreementScore,
      lowConfidence: stats.lowConfidence,
      apiCallsUsed: stats.count
    },
    descriptionValidation: {
      validatedByTemplate: !numberCheck.valid,
      rejectedUnexpectedNumbers: numberCheck.valid ? [] : numberCheck.unexpectedNumbers
    },
    _meta: {
      provider: representative._meta?.provider || 'gemini',
      model: `${representative._meta?.model || 'gemini'} (N=${stats.count} median fallback)`,
      processingTimeMs: Date.now() - startedAt
    }
  };
}

module.exports = {
  getConsistencyRunCount,
  analyzeThermalPipeline,
  callPythonDetector,
  summarizeDetectorOutputWithLlm
};
