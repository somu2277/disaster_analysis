const { GoogleGenAI, Type } = require('@google/genai');
const {
  toGeminiPart,
  parseJsonResponse,
  clampNumber,
  normalizeConfidence,
  toNonNegativeInt,
  toNonEmptyString,
  runWithGeminiFallback
} = require('./groqFallbackService');

const VALID_DAMAGE_LEVELS = new Set(['NO DAMAGE', 'LOW', 'MEDIUM', 'HIGH', 'UNCERTAIN']);

const DAMAGE_PROMPT = `Analyze these BEFORE and AFTER disaster images for building damage assessment.
Your task:
1. Match buildings between the BEFORE and AFTER images.
2. Count the total buildings and damaged buildings.
3. Classify each building into NO DAMAGE (0-10%), LOW (11-30%), MEDIUM (31-60%), HIGH (61-100%), or UNCERTAIN.
4. Calculate an estimated visual damage rate for each building.
5. Provide a confidence score (0 to 1).
6. Give a reason for your classification based on visual evidence (e.g. roof damage, structural collapse).
7. If possible, provide normalized bounding box coordinates (ymin, xmin, ymax, xmax between 0 and 1) for each building in the AFTER image.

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
  required: ['totalBuildings', 'damagedBuildings', 'damageDistribution', 'overallDamageRate', 'buildings']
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
  required: ['totalBuildings', 'damagedBuildings', 'damageDistribution', 'overallDamageRate', 'buildings'],
  additionalProperties: false
};

/**
 * Validate and clamp optional normalized bounding box coordinates into [0, 1].
 */
function normalizeBoundingBox(box) {
  if (!box || typeof box !== 'object') {
    return undefined;
  }

  const ymin = Number(box.ymin);
  const xmin = Number(box.xmin);
  const ymax = Number(box.ymax);
  const xmax = Number(box.xmax);

  if (![ymin, xmin, ymax, xmax].every(Number.isFinite)) {
    return undefined;
  }

  return {
    ymin: clampNumber(ymin, 0, 1, 0),
    xmin: clampNumber(xmin, 0, 1, 0),
    ymax: clampNumber(ymax, 0, 1, 0),
    xmax: clampNumber(xmax, 0, 1, 0)
  };
}

/**
 * Normalize AI building damage output so it always satisfies DamageAnalysisSchema constraints.
 */
function normalizeDamageResult(raw) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const rawBuildings = Array.isArray(source.buildings) ? source.buildings : [];

  const counts = {
    noDamage: 0,
    low: 0,
    medium: 0,
    high: 0,
    uncertain: 0
  };

  const buildings = rawBuildings.map((bldg, index) => {
    const item = bldg && typeof bldg === 'object' ? bldg : {};
    const rawLevel = typeof item.damageLevel === 'string' ? item.damageLevel.trim().toUpperCase() : 'UNCERTAIN';
    const damageLevel = VALID_DAMAGE_LEVELS.has(rawLevel) ? rawLevel : 'UNCERTAIN';

    if (damageLevel === 'NO DAMAGE') counts.noDamage += 1;
    else if (damageLevel === 'LOW') counts.low += 1;
    else if (damageLevel === 'MEDIUM') counts.medium += 1;
    else if (damageLevel === 'HIGH') counts.high += 1;
    else counts.uncertain += 1;

    const normalized = {
      buildingId: toNonNegativeInt(item.buildingId, index + 1) || index + 1,
      damageLevel,
      damageRate: clampNumber(item.damageRate, 0, 100, 0),
      confidence: normalizeConfidence(item.confidence, 0.5),
      reason: toNonEmptyString(item.reason, 'Visual comparison completed between pre- and post-disaster imagery.')
    };

    const boundingBox = normalizeBoundingBox(item.boundingBox);
    if (boundingBox) {
      normalized.boundingBox = boundingBox;
    }

    return normalized;
  });

  const dist = source.damageDistribution && typeof source.damageDistribution === 'object'
    ? source.damageDistribution
    : {};

  const damageDistribution = {
    noDamage: toNonNegativeInt(dist.noDamage, counts.noDamage),
    low: toNonNegativeInt(dist.low, counts.low),
    medium: toNonNegativeInt(dist.medium, counts.medium),
    high: toNonNegativeInt(dist.high, counts.high),
    uncertain: toNonNegativeInt(dist.uncertain, counts.uncertain)
  };

  const derivedDamaged = damageDistribution.low + damageDistribution.medium + damageDistribution.high;
  const totalBuildings = Math.max(toNonNegativeInt(source.totalBuildings, buildings.length), buildings.length);
  const damagedBuildings = toNonNegativeInt(source.damagedBuildings, derivedDamaged);

  const avgBuildingRate = buildings.length > 0
    ? buildings.reduce((sum, b) => sum + b.damageRate, 0) / buildings.length
    : 0;

  return {
    totalBuildings,
    damagedBuildings,
    damageDistribution,
    overallDamageRate: clampNumber(source.overallDamageRate, 0, 100, Number(avgBuildingRate.toFixed(1))),
    buildings
  };
}

exports.analyzeDamage = async (beforeImagePath, afterImagePath) => {
  return runWithGeminiFallback({
    label: 'damage assessment',
    runGemini: async () => {
      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
      const beforePart = toGeminiPart(beforeImagePath);
      const afterPart = toGeminiPart(afterImagePath);

      const response = await ai.models.generateContent({
        model: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
        contents: [DAMAGE_PROMPT, 'BEFORE IMAGE:', beforePart, 'AFTER IMAGE:', afterPart],
        config: {
          responseMimeType: 'application/json',
          responseSchema: damageSchema
        }
      });

      return parseJsonResponse(response.text);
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
