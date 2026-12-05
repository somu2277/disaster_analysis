const { GoogleGenAI, Type } = require('@google/genai');
const {
  toGeminiPart,
  parseJsonResponse,
  normalizeConfidence,
  toNonNegativeInt,
  toNonEmptyString,
  runWithGeminiFallback
} = require('./groqFallbackService');

const VALID_PERSON_STATUSES = new Set(['normal', 'elevated', 'attention', 'unknown']);

const THERMAL_PROMPT = `Analyze this thermal image for disaster intelligence.
Your task:
1. Determine if humans are present.
2. Count the number of humans.
3. Provide approximate body regions visible.
4. ONLY if reliable temperature information is available in the image, provide the temperature value (in Celsius). If unavailable, explicitly set temperatureAvailable to false and temperature to null. Do NOT hallucinate temperature measurements from standard colorized thermal images unless a scale/measurement is provided.
5. Determine status: normal (if normal temp or seems fine), elevated/attention (if high temp or seems in distress), or unknown.
6. Provide a confidence score (0 to 1).
7. Provide an explanation for each person.`;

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
    aiExplanation: { type: Type.STRING }
  },
  required: ['peopleDetected', 'people', 'overallStatus', 'aiExplanation']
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
    aiExplanation: { type: 'string' }
  },
  required: ['peopleDetected', 'people', 'overallStatus', 'aiExplanation'],
  additionalProperties: false
};

/**
 * Normalize AI thermal output so it always satisfies ThermalAnalysisSchema constraints.
 */
function normalizeThermalResult(raw) {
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

  return {
    peopleDetected: Math.max(toNonNegativeInt(source.peopleDetected, people.length), people.length),
    people,
    overallStatus: toNonEmptyString(source.overallStatus, people.length > 0 ? 'attention' : 'normal'),
    aiExplanation: toNonEmptyString(source.aiExplanation, 'Thermal image analysis completed.')
  };
}

exports.analyzeThermal = async (imagePath) => {
  return runWithGeminiFallback({
    label: 'thermal analysis',
    runGemini: async () => {
      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
      const imagePart = toGeminiPart(imagePath);

      const response = await ai.models.generateContent({
        model: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
        contents: [THERMAL_PROMPT, imagePart],
        config: {
          responseMimeType: 'application/json',
          responseSchema: thermalSchema
        }
      });

      return parseJsonResponse(response.text);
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
