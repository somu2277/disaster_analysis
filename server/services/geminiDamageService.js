const { GoogleGenAI, Type } = require('@google/genai');
const {
  DETERMINISTIC_SEED,
  toGeminiPart,
  parseJsonResponse,
  runWithGeminiFallback
} = require('./groqFallbackService');
const { normalizeAndValidateDamage } = require('../utils/priorityRules');

const VALID_DAMAGE_LEVELS = new Set(['NO DAMAGE', 'LOW', 'MEDIUM', 'HIGH', 'UNCERTAIN']);
const VALID_SEVERITY_LEVELS = new Set(['NO DAMAGE', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL', 'UNCERTAIN']);

const DAMAGE_PROMPT = `Analyze these BEFORE and AFTER disaster images for building damage assessment.
Your task:
1. Scan systematically from left to right and top to bottom to match distinct buildings between the BEFORE and AFTER images.
2. Count the total buildings and damaged buildings consistently.
3. Classify each building into NO DAMAGE (0-10%), LOW (11-30%), MEDIUM (31-60%), HIGH (61-100%), or UNCERTAIN.
4. Calculate an estimated visual damage rate for each building and an overallDamageRate.
5. Provide a confidence score (0 to 1) for each building.
6. Give a reason for each building's classification based on visual evidence (e.g. roof damage, structural collapse).
7. Provide an overall damageClassification (e.g. NO VISIBLE DAMAGE, MINOR STRUCTURAL DAMAGE, MODERATE STRUCTURAL DAMAGE, SEVERE STRUCTURAL DAMAGE), severityLevel (NO DAMAGE, LOW, MEDIUM, HIGH, CRITICAL, or UNCERTAIN), a concise summary of findings, and up to 4 recovery recommendations grounded in the visual evidence.
8. If possible, provide normalized bounding box coordinates (ymin, xmin, ymax, xmax between 0 and 1) for each building in the AFTER image.

Remember: these are estimated visual damage rates, not certified structural-engineering assessments.`;

const damageSchema = {
  type: Type.OBJECT,
  properties: {
    totalBuildings: { type: Type.INTEGER },
    damagedBuildings: { type: Type.INTEGER },
    damageDistribution: {
      type: Type.OBJECT,
      properties: {
        noDamage: { type: Type.INTEGER },
        low: { type: Type.INTEGER },
        medium: { type: Type.INTEGER },
        high: { type: Type.INTEGER },
        uncertain: { type: Type.INTEGER }
      },
      required: ['noDamage', 'low', 'medium', 'high', 'uncertain']
    },
    overallDamageRate: { type: Type.NUMBER },
    damageClassification: { type: Type.STRING },
    severityLevel: { type: Type.STRING, enum: ['NO DAMAGE', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL', 'UNCERTAIN'] },
    summary: { type: Type.STRING },
    recommendations: {
      type: Type.ARRAY,
      items: { type: Type.STRING }
    },
    buildings: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          buildingId: { type: Type.INTEGER },
          damageLevel: { type: Type.STRING, enum: ['NO DAMAGE', 'LOW', 'MEDIUM', 'HIGH', 'UNCERTAIN'] },
          damageRate: { type: Type.NUMBER },
          confidence: { type: Type.NUMBER },
          reason: { type: Type.STRING },
          boundingBox: {
            type: Type.OBJECT,
            properties: {
              ymin: { type: Type.NUMBER },
              xmin: { type: Type.NUMBER },
              ymax: { type: Type.NUMBER },
              xmax: { type: Type.NUMBER }
            }
          }
        },
        required: ['buildingId', 'damageLevel', 'damageRate', 'confidence', 'reason']
      }
    }
  },
  required: [
    'totalBuildings',
    'damagedBuildings',
    'damageDistribution',
    'overallDamageRate',
    'damageClassification',
    'severityLevel',
    'summary',
    'recommendations',
    'buildings'
  ]
};

const damageGroqJsonSchema = {
  type: 'object',
  properties: {
    totalBuildings: { type: 'integer' },
    damagedBuildings: { type: 'integer' },
    damageDistribution: {
      type: 'object',
      properties: {
        noDamage: { type: 'integer' },
        low: { type: 'integer' },
        medium: { type: 'integer' },
        high: { type: 'integer' },
        uncertain: { type: 'integer' }
      },
      required: ['noDamage', 'low', 'medium', 'high', 'uncertain'],
      additionalProperties: false
    },
    overallDamageRate: { type: 'number' },
    damageClassification: { type: 'string' },
    severityLevel: { type: 'string', enum: ['NO DAMAGE', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL', 'UNCERTAIN'] },
    summary: { type: 'string' },
    recommendations: {
      type: 'array',
      items: { type: 'string' }
    },
    buildings: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          buildingId: { type: 'integer' },
          damageLevel: { type: 'string', enum: ['NO DAMAGE', 'LOW', 'MEDIUM', 'HIGH', 'UNCERTAIN'] },
          damageRate: { type: 'number' },
          confidence: { type: 'number' },
          reason: { type: 'string' },
          boundingBox: {
            anyOf: [
              {
                type: 'object',
                properties: {
                  ymin: { type: 'number' },
                  xmin: { type: 'number' },
                  ymax: { type: 'number' },
                  xmax: { type: 'number' }
                },
                required: ['ymin', 'xmin', 'ymax', 'xmax'],
                additionalProperties: false
              },
              { type: 'null' }
            ]
          }
        },
        required: ['buildingId', 'damageLevel', 'damageRate', 'confidence', 'reason', 'boundingBox'],
        additionalProperties: false
      }
    }
  },
  required: [
    'totalBuildings',
    'damagedBuildings',
    'damageDistribution',
    'overallDamageRate',
    'damageClassification',
    'severityLevel',
    'summary',
    'recommendations',
    'buildings'
  ],
  additionalProperties: false
};

/**
 * Normalize AI building damage output through the single-source-of-truth validator.
 */
function normalizeDamageResult(raw, meta = {}) {
  return normalizeAndValidateDamage(raw, meta);
}

exports.analyzeDamage = async (beforeImagePath, afterImagePath) => {
  return runWithGeminiFallback({
    label: 'damage assessment',
    runGemini: async () => {
      const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
      const beforePart = toGeminiPart(beforeImagePath);
      const afterPart = toGeminiPart(afterImagePath);

      const response = await ai.models.generateContent({
        model,
        contents: [DAMAGE_PROMPT, 'BEFORE IMAGE:', beforePart, 'AFTER IMAGE:', afterPart],
        config: {
          temperature: 0,
          topP: 1,
          seed: DETERMINISTIC_SEED,
          responseMimeType: 'application/json',
          responseSchema: damageSchema
        }
      });

      return {
        model,
        data: parseJsonResponse(response.text)
      };
    },
    groqOptions: {
      prompt: DAMAGE_PROMPT,
      images: [
        { label: 'BEFORE IMAGE:', filePath: beforeImagePath },
        { label: 'AFTER IMAGE:', filePath: afterImagePath }
      ],
      schemaName: 'damage_assessment',
      jsonSchema: damageGroqJsonSchema
    },
    normalize: normalizeDamageResult
  });
};
