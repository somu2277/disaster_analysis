const ThermalAnalysis = require('../models/ThermalAnalysis');
const DamageAnalysis = require('../models/DamageAnalysis');
const { serializeThermalRecord, serializeDamageRecord } = require('../utils/analysisSerializer');
const { findRecordByIdOrAnalysisId } = require('../utils/analysisLookup');
const { generateAnalysisPdfBuffer } = require('../utils/pdfGenerator');

const VALID_TYPES = new Set(['all', 'thermal', 'damage']);
const VALID_SORTS = new Set(['newest', 'oldest']);

/**
 * Parse and validate an optional date query parameter into a Date instance.
 */
function parseDateBoundary(rawValue, isEndOfDay = false) {
  if (!rawValue || typeof rawValue !== 'string' || !rawValue.trim()) {
    return { provided: false, valid: true, date: null };
  }
  const trimmed = rawValue.trim();
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    return { provided: true, valid: false, date: null };
  }
  if (isEndOfDay && /^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    parsed.setUTCHours(23, 59, 59, 999);
  }
  return { provided: true, valid: true, date: parsed };
}

/**
 * Match a serialized record against a free-text query (ID, date, or findings).
 */
function matchesSearchQuery(record, query) {
  const q = query.toLowerCase();
  const created = record.createdAt ? new Date(record.createdAt) : null;
  const dateVariants = created && !Number.isNaN(created.getTime())
    ? [
        created.toISOString().slice(0, 10),
        created.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
        created.toLocaleString('en-GB')
      ]
    : [];

  const haystack = [
    record._id,
    record.analysisId,
    record.analysisType,
    record.status,
    ...dateVariants,
    record.overallStatus,
    record.riskLevel,
    record.aiExplanation,
    record.damageClassification,
    record.severityLevel,
    record.summary,
    record.peopleDetected !== undefined ? `${record.peopleDetected} people` : '',
    record.totalBuildings !== undefined ? `${record.damagedBuildings} ${record.totalBuildings}` : ''
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  return haystack.includes(q);
}

/**
 * Resolve a single thermal or damage record by explicit type or automatic ID detection.
 */
async function resolveSingleRecord(rawType, rawId) {
  const typeParam = (rawType || 'auto').trim().toLowerCase();
  const id = (rawId || '').trim();

  if (typeParam !== 'auto' && typeParam !== 'thermal' && typeParam !== 'damage') {
    return { errorStatus: 400, errorMessage: 'Invalid analysis type. Expected thermal or damage.' };
  }

  let inferredType = typeParam;
  if (inferredType === 'auto') {
    if (id.toUpperCase().startsWith('THM-')) inferredType = 'thermal';
    else if (id.toUpperCase().startsWith('DMG-')) inferredType = 'damage';
  }

  if (inferredType === 'thermal' || inferredType === 'damage') {
    const Model = inferredType === 'thermal' ? ThermalAnalysis : DamageAnalysis;
    const serialize = inferredType === 'thermal' ? serializeThermalRecord : serializeDamageRecord;
    const { invalidId, record } = await findRecordByIdOrAnalysisId(Model, id);

    if (invalidId) {
      return { errorStatus: 400, errorMessage: 'Invalid analysis ID format.' };
    }
    if (!record) {
      return { errorStatus: 404, errorMessage: 'Analysis record not found.' };
    }
    return { record: serialize(record) };
  }

  // Fallback for MongoDB 24-char ObjectId when type is auto
  const thermalLookup = await findRecordByIdOrAnalysisId(ThermalAnalysis, id);
  if (thermalLookup.invalidId) {
    return { errorStatus: 400, errorMessage: 'Invalid analysis ID format.' };
  }
  if (thermalLookup.record) {
    return { record: serializeThermalRecord(thermalLookup.record) };
  }

  const damageLookup = await findRecordByIdOrAnalysisId(DamageAnalysis, id);
  if (damageLookup.record) {
    return { record: serializeDamageRecord(damageLookup.record) };
  }

  return { errorStatus: 404, errorMessage: 'Analysis record not found.' };
}

exports.getAllHistory = async (req, res, next) => {
  try {
    const type = (req.query.type || 'all').toString().toLowerCase();
    const sort = (req.query.sort || 'newest').toString().toLowerCase();
    const search = (req.query.search || '').toString().trim();

    if (!VALID_TYPES.has(type)) {
      return res.status(400).json({ message: 'Invalid type filter. Use all, thermal, or damage.' });
    }
    if (!VALID_SORTS.has(sort)) {
      return res.status(400).json({ message: 'Invalid sort option. Use newest or oldest.' });
    }

    const startParsed = parseDateBoundary(req.query.startDate, false);
    const endParsed = parseDateBoundary(req.query.endDate, true);
    if (!startParsed.valid || !endParsed.valid) {
      return res.status(400).json({ message: 'Invalid date range filter format.' });
    }

    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 12));

    const dateQuery = {};
    if (startParsed.date || endParsed.date) {
      dateQuery.createdAt = {};
      if (startParsed.date) dateQuery.createdAt.$gte = startParsed.date;
      if (endParsed.date) dateQuery.createdAt.$lte = endParsed.date;
    }

    const sortDir = sort === 'oldest' ? 1 : -1;

    const [thermalCount, damageCount, thermalDocs, damageDocs] = await Promise.all([
      ThermalAnalysis.countDocuments(),
      DamageAnalysis.countDocuments(),
      type === 'all' || type === 'thermal'
        ? ThermalAnalysis.find(dateQuery).sort({ createdAt: sortDir })
        : Promise.resolve([]),
      type === 'all' || type === 'damage'
        ? DamageAnalysis.find(dateQuery).sort({ createdAt: sortDir })
        : Promise.resolve([])
    ]);

    let combined = [
      ...thermalDocs.map(serializeThermalRecord),
      ...damageDocs.map(serializeDamageRecord)
    ];

    if (search) {
      combined = combined.filter((item) => matchesSearchQuery(item, search));
    }

    combined.sort((a, b) => {
      const diff = new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      return sort === 'oldest' ? -diff : diff;
    });

    const total = combined.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const safePage = Math.min(page, totalPages);
    const startIdx = (safePage - 1) * limit;
    const paginated = combined.slice(startIdx, startIdx + limit);

    return res.json({
      success: true,
      records: paginated,
      total,
      page: safePage,
      limit,
      totalPages,
      counts: {
        all: thermalCount + damageCount,
        thermal: thermalCount,
        damage: damageCount
      }
    });
  } catch (error) {
    return next(error);
  }
};

exports.getHistoryDetail = async (req, res, next) => {
  try {
    const resolved = await resolveSingleRecord(req.params.type || 'auto', req.params.id);
    if (resolved.errorStatus) {
      return res.status(resolved.errorStatus).json({ message: resolved.errorMessage });
    }
    return res.json({
      success: true,
      record: resolved.record
    });
  } catch (error) {
    return next(error);
  }
};

exports.downloadHistoryReport = async (req, res, next) => {
  try {
    const resolved = await resolveSingleRecord(req.params.type || 'auto', req.params.id);
    if (resolved.errorStatus) {
      return res.status(resolved.errorStatus).json({ message: resolved.errorMessage });
    }

    const record = resolved.record;
    const safeId = (record.analysisId || record._id).replace(/[^a-zA-Z0-9_-]/g, '');

    if ((req.query.format || 'pdf').toString().toLowerCase() === 'json') {
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Content-Disposition', `attachment; filename="${safeId}-report.json"`);
      return res.send(JSON.stringify(record, null, 2));
    }

    const pdfBuffer = generateAnalysisPdfBuffer(record);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${safeId}-report.pdf"`);
    res.setHeader('Content-Length', pdfBuffer.length);
    return res.send(pdfBuffer);
  } catch (error) {
    return next(error);
  }
};
