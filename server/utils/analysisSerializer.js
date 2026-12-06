const crypto = require('crypto');

/**
 * Generate a readable unique analysis identifier (e.g. THM-20261206-A1B2C3).
 */
function generateAnalysisId(prefix) {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const randomPart = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `${prefix}-${datePart}-${randomPart}`;
}

/**
 * Normalize an uploaded file path to a safe relative 'uploads/<filename>' URL path.
 */
function normalizeImagePath(rawPath) {
  if (!rawPath || typeof rawPath !== 'string') {
    return null;
  }
  const slashNormalized = rawPath.replace(/\\/g, '/').replace(/^\/+/, '');
  const uploadsIdx = slashNormalized.lastIndexOf('uploads/');
  if (uploadsIdx !== -1) {
    return slashNormalized.slice(uploadsIdx);
  }
  return slashNormalized;
}

/**
 * Derive a thermal risk level from stored record fields without inventing missing data.
 */
function resolveThermalRiskLevel(doc) {
  if (doc.riskLevel) {
    return doc.riskLevel;
  }
  const people = Array.isArray(doc.people) ? doc.people : [];
  const hasAttention = people.some((p) => p.status === 'attention');
  const hasElevated = people.some((p) => p.status === 'elevated');
  const overall = (doc.overallStatus || '').toLowerCase();

  if (overall === 'critical' || overall === 'high') return 'HIGH';
  if (hasAttention || overall === 'attention') return 'HIGH';
  if (hasElevated || overall === 'elevated') return 'MEDIUM';
  if (overall === 'unknown') return 'UNKNOWN';
  return 'LOW';
}

/**
 * Derive average confidence score from stored people detections if top-level score is absent.
 */
function resolveThermalConfidence(doc) {
  if (typeof doc.confidenceScore === 'number' && Number.isFinite(doc.confidenceScore)) {
    return doc.confidenceScore;
  }
  const people = Array.isArray(doc.people) ? doc.people : [];
  const scores = people
    .map((p) => Number(p.confidence))
    .filter((n) => Number.isFinite(n));

  if (scores.length === 0) {
    return null;
  }
  const avg = scores.reduce((sum, n) => sum + n, 0) / scores.length;
  return Number(avg.toFixed(3));
}

/**
 * Derive overall building damage severity from stored counts/fields.
 */
function resolveDamageSeverity(doc) {
  if (doc.severityLevel) {
    return doc.severityLevel;
  }
  if ((doc.highDamage || 0) > 0) return 'HIGH';
  if ((doc.mediumDamage || 0) > 0) return 'MEDIUM';
  if ((doc.lowDamage || 0) > 0) return 'LOW';
  if ((doc.totalBuildings || 0) === 0 && (doc.uncertain || 0) > 0) return 'UNCERTAIN';
  return 'NO DAMAGE';
}

/**
 * Derive human-readable damage classification from stored severity or counts.
 */
function resolveDamageClassification(doc) {
  if (doc.damageClassification) {
    return doc.damageClassification;
  }
  const severity = resolveDamageSeverity(doc);
  switch (severity) {
    case 'CRITICAL':
    case 'HIGH':
      return 'SEVERE STRUCTURAL DAMAGE';
    case 'MEDIUM':
      return 'MODERATE STRUCTURAL DAMAGE';
    case 'LOW':
      return 'MINOR STRUCTURAL DAMAGE';
    case 'UNCERTAIN':
      return 'UNCERTAIN ASSESSMENT';
    default:
      return 'NO VISIBLE DAMAGE';
  }
}

/**
 * Derive average confidence score across detected buildings when top-level score is absent.
 */
function resolveDamageConfidence(doc) {
  if (typeof doc.confidenceScore === 'number' && Number.isFinite(doc.confidenceScore)) {
    return doc.confidenceScore;
  }
  const buildings = Array.isArray(doc.buildings) ? doc.buildings : [];
  const scores = buildings
    .map((b) => Number(b.confidence))
    .filter((n) => Number.isFinite(n));

  if (scores.length === 0) {
    return null;
  }
  const avg = scores.reduce((sum, n) => sum + n, 0) / scores.length;
  return Number(avg.toFixed(3));
}

/**
 * Build a concise thermal temperature summary string using only available stored readings.
 */
function summarizeThermalTemperatures(people = []) {
  const temps = people
    .filter((p) => p.temperatureAvailable && typeof p.temperature === 'number' && Number.isFinite(p.temperature))
    .map((p) => p.temperature);

  if (temps.length === 0) {
    return {
      available: false,
      min: null,
      max: null,
      readingsCount: 0
    };
  }

  return {
    available: true,
    min: Math.min(...temps),
    max: Math.max(...temps),
    readingsCount: temps.length
  };
}

/**
 * Serialize a ThermalAnalysis Mongoose document into a uniform API record.
 */
function serializeThermalRecord(rawDoc) {
  if (!rawDoc) return null;
  const doc = typeof rawDoc.toObject === 'function' ? rawDoc.toObject() : rawDoc;
  const people = Array.isArray(doc.people) ? doc.people : [];

  return {
    _id: String(doc._id),
    analysisId: doc.analysisId || String(doc._id),
    analysisType: 'thermal',
    _type: 'thermal',
    imagePath: normalizeImagePath(doc.imagePath),
    processedImagePath: normalizeImagePath(doc.processedImagePath),
    peopleDetected: doc.peopleDetected ?? 0,
    people,
    temperatureSummary: summarizeThermalTemperatures(people),
    overallStatus: doc.overallStatus || 'normal',
    riskLevel: resolveThermalRiskLevel(doc),
    confidenceScore: resolveThermalConfidence(doc),
    aiExplanation: doc.aiExplanation || '',
    recommendations: Array.isArray(doc.recommendations) ? doc.recommendations : [],
    status: doc.status || 'COMPLETED',
    metadata: doc.metadata || null,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt || doc.createdAt
  };
}

/**
 * Serialize a DamageAnalysis Mongoose document into a uniform API record.
 */
function serializeDamageRecord(rawDoc) {
  if (!rawDoc) return null;
  const doc = typeof rawDoc.toObject === 'function' ? rawDoc.toObject() : rawDoc;
  const buildings = Array.isArray(doc.buildings) ? doc.buildings : [];
  const severityLevel = resolveDamageSeverity(doc);
  const damageClassification = resolveDamageClassification(doc);

  const fallbackSummary =
    doc.summary ||
    (doc.totalBuildings > 0
      ? `Assessed ${doc.totalBuildings} building(s): ${doc.damagedBuildings} confirmed damaged (${Math.round(doc.overallDamageRate || 0)}% estimated visual damage rate).`
      : 'No buildings identified in comparison imagery.');

  return {
    _id: String(doc._id),
    analysisId: doc.analysisId || String(doc._id),
    analysisType: 'damage',
    _type: 'damage',
    beforeImagePath: normalizeImagePath(doc.beforeImagePath),
    afterImagePath: normalizeImagePath(doc.afterImagePath),
    processedImagePath: normalizeImagePath(doc.processedImagePath),
    totalBuildings: doc.totalBuildings ?? 0,
    damagedBuildings: doc.damagedBuildings ?? 0,
    noDamage: doc.noDamage ?? 0,
    lowDamage: doc.lowDamage ?? 0,
    mediumDamage: doc.mediumDamage ?? 0,
    highDamage: doc.highDamage ?? 0,
    uncertain: doc.uncertain ?? 0,
    overallDamageRate: doc.overallDamageRate ?? 0,
    damageClassification,
    severityLevel,
    confidenceScore: resolveDamageConfidence(doc),
    summary: fallbackSummary,
    recommendations: Array.isArray(doc.recommendations) ? doc.recommendations : [],
    buildings,
    status: doc.status || 'COMPLETED',
    metadata: doc.metadata || null,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt || doc.createdAt
  };
}

module.exports = {
  generateAnalysisId,
  normalizeImagePath,
  serializeThermalRecord,
  serializeDamageRecord
};
