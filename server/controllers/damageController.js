const DamageAnalysis = require('../models/DamageAnalysis');
const geminiDamageService = require('../services/geminiDamageService');
const { DETERMINISTIC_CACHE_VERSION } = require('../services/groqFallbackService');
const { serializeDamageRecord } = require('../utils/analysisSerializer');
const { findRecordByIdOrAnalysisId, computeFilesHash, cleanupFiles } = require('../utils/analysisLookup');
const { saveFilesToDb, deleteStoredImages, resolveOrSaveImagePaths } = require('../utils/imageStorage');

exports.analyzeDamage = async (req, res, next) => {
  const beforeFile = req.files?.beforeImage?.[0] || null;
  const afterFile = req.files?.afterImage?.[0] || null;
  const uploadedPaths = [beforeFile?.path, afterFile?.path].filter(Boolean);
  let persistedFilenames = [];
  const startedAt = Date.now();

  try {
    if (!beforeFile || !afterFile) {
      cleanupFiles(uploadedPaths);
      return res.status(400).json({ message: 'Please upload both BEFORE and AFTER images.' });
    }

    const idempotencyKey = (req.get('Idempotency-Key') || '').trim() || undefined;
    if (idempotencyKey) {
      const existingByKey = await DamageAnalysis.findOne({ idempotencyKey });
      if (existingByKey) {
        cleanupFiles(uploadedPaths);
        return res.status(200).json(serializeDamageRecord(existingByKey));
      }
    }

    const requestHash = computeFilesHash([beforeFile.path, afterFile.path]);

    if (!idempotencyKey) {
      const recentCutoff = new Date(Date.now() - 8000);
      const recentDuplicate = await DamageAnalysis.findOne({
        requestHash,
        createdAt: { $gte: recentCutoff }
      });
      if (recentDuplicate) {
        cleanupFiles(uploadedPaths);
        return res.status(200).json(serializeDamageRecord(recentDuplicate));
      }
    }

    // Reuse prior deterministic result for identical before/after image pairs
    const cachedMatch = await DamageAnalysis.findOne({
      requestHash,
      status: 'COMPLETED',
      'metadata.cacheVersion': DETERMINISTIC_CACHE_VERSION
    }).sort({ createdAt: -1 });

    let prediction;
    let beforeImagePath;
    let afterImagePath;

    if (cachedMatch) {
      const cached = cachedMatch.toObject();
      const resolved = await resolveOrSaveImagePaths([
        { existingPath: cached.beforeImagePath, file: beforeFile },
        { existingPath: cached.afterImagePath, file: afterFile }
      ]);
      persistedFilenames = resolved.persistedFilenames;
      [beforeImagePath, afterImagePath] = resolved.paths;
      prediction = {
        totalBuildings: cached.totalBuildings,
        damagedBuildings: cached.damagedBuildings,
        damageDistribution: {
          noDamage: cached.noDamage,
          low: cached.lowDamage,
          medium: cached.mediumDamage,
          high: cached.highDamage,
          uncertain: cached.uncertain
        },
        overallDamageRate: cached.overallDamageRate,
        damageClassification: cached.damageClassification,
        severityLevel: cached.severityLevel,
        confidenceScore: cached.confidenceScore,
        summary: cached.summary,
        recommendations: cached.recommendations,
        buildings: cached.buildings,
        _meta: {
          provider: cached.metadata?.provider || 'cached',
          model: cached.metadata?.model || 'deterministic-cache',
          processingTimeMs: Date.now() - startedAt
        }
      };
    } else {
      prediction = await geminiDamageService.analyzeDamage(beforeFile.path, afterFile.path);
      persistedFilenames = await saveFilesToDb([beforeFile, afterFile]);
      beforeImagePath = `uploads/${beforeFile.filename}`;
      afterImagePath = `uploads/${afterFile.filename}`;
    }

    const analysis = new DamageAnalysis({
      beforeImagePath,
      afterImagePath,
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
    return res.status(201).json(serializeDamageRecord(saved));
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
    return res.json(history.map(serializeDamageRecord));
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
