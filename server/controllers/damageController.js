const DamageAnalysis = require('../models/DamageAnalysis');
const geminiDamageService = require('../services/geminiDamageService');
const { DETERMINISTIC_CACHE_VERSION } = require('../services/groqFallbackService');
const { serializeDamageRecord } = require('../utils/analysisSerializer');
const { findRecordByIdOrAnalysisId, computeFilesHash, cleanupFiles } = require('../utils/analysisLookup');
const { saveFilesToDb, deleteStoredImages } = require('../utils/imageStorage');

exports.analyzeDamage = async (req, res, next) => {
  const beforeFile = req.files?.beforeImage?.[0] || null;
  const afterFile = req.files?.afterImage?.[0] || null;
  const uploadedPaths = [beforeFile?.path, afterFile?.path].filter(Boolean);
  let persistedFilenames = [];

  try {
    if (!beforeFile || !afterFile) {
      cleanupFiles(uploadedPaths);
      return res.status(400).json({ message: 'Please upload both BEFORE and AFTER images.' });
    }

    const forceReanalyze =
      String(req.query.forceReanalyze || req.body?.forceReanalyze || '').toLowerCase() === 'true';

    const idempotencyKey = (req.get('Idempotency-Key') || '').trim() || undefined;
    if (idempotencyKey && !forceReanalyze) {
      const existingByKey = await DamageAnalysis.findOne({ idempotencyKey });
      if (existingByKey) {
        cleanupFiles(uploadedPaths);
        return res.status(200).json(serializeDamageRecord(existingByKey, { cached: true }));
      }
    }

    const requestHash = computeFilesHash([beforeFile.path, afterFile.path], `damage|${DETERMINISTIC_CACHE_VERSION}`);

    if (!forceReanalyze) {
      const cachedMatch = await DamageAnalysis.findOne({
        requestHash,
        status: 'COMPLETED'
      }).sort({ version: -1, createdAt: -1 });

      if (cachedMatch) {
        cleanupFiles(uploadedPaths);
        return res.status(200).json(serializeDamageRecord(cachedMatch, { cached: true }));
      }
    }

    const existingVersions = await DamageAnalysis.countDocuments({ requestHash });
    const nextVersion = existingVersions + 1;

    const prediction = await geminiDamageService.analyzeDamage(beforeFile.path, afterFile.path);
    persistedFilenames = await saveFilesToDb([beforeFile, afterFile]);

    const analysis = new DamageAnalysis({
      version: nextVersion,
      beforeImagePath: `uploads/${beforeFile.filename}`,
      afterImagePath: `uploads/${afterFile.filename}`,
      totalBuildings: prediction.totalBuildings,
      damagedBuildings: prediction.damagedBuildings,
      noDamage: prediction.damageDistribution.noDamage,
      lowDamage: prediction.damageDistribution.low,
      mediumDamage: prediction.damageDistribution.medium,
      highDamage: prediction.damageDistribution.high,
      uncertain: prediction.damageDistribution.uncertain,
      overallDamageRate: prediction.overallDamageRate,
      damageClassification: prediction.damageClassification,
      severityLevel: prediction.severityLevel,
      confidenceScore: prediction.confidenceScore,
      summary: prediction.summary,
      recommendations: prediction.recommendations,
      buildings: prediction.buildings,
      isEstimatedByLlm: true,
      radiometric: false,
      isMocked: false,
      consistencyValidated: true,
      status: 'COMPLETED',
      requestHash,
      idempotencyKey,
      metadata: {
        provider: prediction._meta?.provider,
        model: prediction._meta?.model,
        processingTimeMs: prediction._meta?.processingTimeMs,
        cacheVersion: DETERMINISTIC_CACHE_VERSION,
        beforeFilename: beforeFile.originalname,
        afterFilename: afterFile.originalname,
        beforeSizeBytes: beforeFile.size,
        afterSizeBytes: afterFile.size
      }
    });

    const saved = await analysis.save();
    return res.status(201).json(serializeDamageRecord(saved, { cached: false }));
  } catch (error) {
    await deleteStoredImages(persistedFilenames);
    cleanupFiles(uploadedPaths);
    return next(error);
  }
};

exports.getLatest = async (req, res, next) => {
  try {
    const latest = await DamageAnalysis.findOne({ status: { $ne: 'FAILED' } }).sort({ createdAt: -1 });
    return res.json({
      success: true,
      record: serializeDamageRecord(latest)
    });
  } catch (error) {
    return next(error);
  }
};

exports.getHistory = async (req, res, next) => {
  try {
    const history = await DamageAnalysis.find().sort({ createdAt: -1 });
    return res.json(history.map((doc) => serializeDamageRecord(doc)));
  } catch (error) {
    return next(error);
  }
};

exports.getDamageAnalysisById = async (req, res, next) => {
  try {
    const { invalidId, record } = await findRecordByIdOrAnalysisId(DamageAnalysis, req.params.id);
    if (invalidId) {
      return res.status(400).json({ message: 'Invalid damage analysis ID format.' });
    }
    if (!record) {
      return res.status(404).json({ message: 'Building damage analysis not found.' });
    }
    return res.json(serializeDamageRecord(record));
  } catch (error) {
    return next(error);
  }
};
