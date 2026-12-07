const { GoogleGenAI, Type } = require('@google/genai');
const {
  DETERMINISTIC_SEED,
  toGeminiPart,
  parseJsonResponse,
  normalizeConfidence,
  toNonNegativeInt,
  toNonEmptyString,
  normalizeStringList,
  runWithGeminiFallback
} = require('./groqFallbackService');

const VALID_PERSON_STATUSES = new Set(['normal', 'elevated', 'attention', 'unknown']);
const VALID_RISK_LEVELS = new Set(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL', 'UNKNOWN']);

const THERMAL_PROMPT = `Analyze this thermal image for disaster intelligence.
Your task:
1. Determine if humans are present.
2. Scan systematically from foreground/left to right and count ONLY clearly distinguishable human figures (do not guess ambiguous distant background shapes or double-count overlapping limbs).
3. Provide approximate body regions visible for each counted person.
4. ONLY if reliable temperature information is available in the image, provide the temperature value (in Celsius). If unavailable, explicitly set temperatureAvailable to false and temperature to null. Do NOT hallucinate temperature measurements from standard colorized thermal images unless a scale/measurement is provided.
5. Determine per-person status: normal (if normal temp or seems fine), elevated/attention (if high temp or seems in distress), or unknown.
6. Provide a confidence score (0 to 1) for each person.
7. Provide an explanation for each person, an overallStatus, a riskLevel (LOW, MEDIUM, HIGH, CRITICAL, or UNKNOWN), a detailed aiExplanation summary, and up to 4 concise operational recommendations grounded strictly in the visual findings.`;

const thermalSchema = {
  type: Type.OBJECT,
  properties: {
    peopleDetected: { type: Type.INTEGER },
    people: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          id: { type: Type.INTEGER },
          temperature: { type: Type.NUMBER, nullable: true },
          temperatureAvailable: { type: Type.BOOLEAN },
          status: { type: Type.STRING, enum: ['normal', 'elevated', 'attention', 'unknown'] },
          confidence: { type: Type.NUMBER },
          bodyRegion: { type: Type.STRING },
          explanation: { type: Type.STRING }
        },
        required: ['id', 'temperatureAvailable', 'status', 'confidence', 'bodyRegion', 'explanation']
      }
    },
    overallStatus: { type: Type.STRING },
    riskLevel: { type: Type.STRING, enum: ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL', 'UNKNOWN'] },
    aiExplanation: { type: Type.STRING },
    recommendations: {
      type: Type.ARRAY,
      items: { type: Type.STRING }
    }
  },
  required: ['peopleDetected', 'people', 'overallStatus', 'riskLevel', 'aiExplanation', 'recommendations']
};

const thermalGroqJsonSchema = {
  type: 'object',
  properties: {
    peopleDetected: { type: 'integer' },
    people: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'integer' },
          temperature: { type: ['number', 'null'] },
          temperatureAvailable: { type: 'boolean' },
          status: { type: 'string', enum: ['normal', 'elevated', 'attention', 'unknown'] },
          confidence: { type: 'number' },
          bodyRegion: { type: 'string' },
          explanation: { type: 'string' }
        },
        required: [
          'id',
          'temperature',
          'temperatureAvailable',
          'status',
          'confidence',
          'bodyRegion',
          'explanation'
        ],
        additionalProperties: false
      }
    },
    overallStatus: { type: 'string' },
    riskLevel: { type: 'string', enum: ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL', 'UNKNOWN'] },
    aiExplanation: { type: 'string' },
    recommendations: {
      type: 'array',
      items: { type: 'string' }
    }
  },
  required: ['peopleDetected', 'people', 'overallStatus', 'riskLevel', 'aiExplanation', 'recommendations'],
  additionalProperties: false
};

/**
 * Derive fallback risk level from person statuses when model omits riskLevel.
 */
function inferThermalRisk(people, overallStatus) {
  if (people.some((p) => p.status === 'attention')) return 'HIGH';
  if (people.some((p) => p.status === 'elevated')) return 'MEDIUM';
  const normalized = (overallStatus || '').trim().toLowerCase();
  if (normalized === 'attention' || normalized === 'critical') return 'HIGH';
  if (normalized === 'elevated') return 'MEDIUM';
  if (normalized === 'unknown') return 'UNKNOWN';
  return 'LOW';
}

/**
 * Normalize AI thermal output so it always satisfies ThermalAnalysisSchema constraints.
 */
function normalizeThermalResult(raw, meta = {}) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const rawPeople = Array.isArray(source.people) ? source.people : [];

  const people = rawPeople.map((person, index) => {
    const item = person && typeof person === 'object' ? person : {};
    const parsedTemp = Number(item.temperature);
    const hasTemp =
      Boolean(item.temperatureAvailable) &&
      item.temperature !== null &&
      item.temperature !== undefined &&
      Number.isFinite(parsedTemp);

    const rawStatus = typeof item.status === 'string' ? item.status.trim().toLowerCase() : 'unknown';
    const status = VALID_PERSON_STATUSES.has(rawStatus) ? rawStatus : 'unknown';

    return {
      id: toNonNegativeInt(item.id, index + 1) || index + 1,
      temperature: hasTemp ? parsedTemp : null,
      temperatureAvailable: hasTemp,
      status,
      confidence: normalizeConfidence(item.confidence, 0.5),
      bodyRegion: toNonEmptyString(item.bodyRegion, 'visible torso/head'),
      explanation: toNonEmptyString(item.explanation, 'Thermal signature detected.')
    };
  });

  const overallStatus = toNonEmptyString(
    source.overallStatus,
    people.some((p) => p.status === 'attention' || p.status === 'elevated') ? 'attention' : 'normal'
  );
  const rawRisk = typeof source.riskLevel === 'string' ? source.riskLevel.trim().toUpperCase() : '';
  const riskLevel = VALID_RISK_LEVELS.has(rawRisk) ? rawRisk : inferThermalRisk(people, overallStatus);

  const confidenceScore = people.length > 0
    ? Number((people.reduce((sum, p) => sum + p.confidence, 0) / people.length).toFixed(3))
    : null;

  return {
    peopleDetected: Math.max(toNonNegativeInt(source.peopleDetected, people.length), people.length),
    people,
    overallStatus,
    riskLevel,
    confidenceScore,
    aiExplanation: toNonEmptyString(source.aiExplanation, 'Thermal image analysis completed.'),
    recommendations: normalizeStringList(source.recommendations, 5),
    _meta: {
      provider: meta.provider || 'unknown',
      model: meta.model || 'unknown',
      processingTimeMs: meta.processingTimeMs || 0
    }
  };
}

exports.analyzeThermal = async (imagePath) => {
  return runWithGeminiFallback({
    label: 'thermal analysis',
    runGemini: async () => {
      const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
      const imagePart = toGeminiPart(imagePath);

      const response = await ai.models.generateContent({
        model,
        contents: [THERMAL_PROMPT, imagePart],
        config: {
          temperature: 0,
          topP: 1,
          seed: DETERMINISTIC_SEED,
          responseMimeType: 'application/json',
          responseSchema: thermalSchema
        }
      });

      return {
        model,
        data: parseJsonResponse(response.text)
      };
    },
    groqOptions: {
      prompt: THERMAL_PROMPT,
      images: [{ filePath: imagePath }],
      schemaName: 'thermal_analysis',
      jsonSchema: thermalGroqJsonSchema
    },
    normalize: normalizeThermalResult
  });
};
