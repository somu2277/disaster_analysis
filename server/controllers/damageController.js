const DamageAnalysis = require('../models/DamageAnalysis');
const geminiDamageService = require('../services/geminiDamageService');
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

    const aiResult = await geminiDamageService.analyzeDamage(beforeFile.path, afterFile.path);
    persistedFilenames = await saveFilesToDb([beforeFile, afterFile]);

    const analysis = new DamageAnalysis({
      beforeImagePath: `uploads/${beforeFile.filename}`,
      afterImagePath: `uploads/${afterFile.filename}`,
      totalBuildings: aiResult.totalBuildings,
      damagedBuildings: aiResult.damagedBuildings,
      noDamage: aiResult.damageDistribution.noDamage,
      lowDamage: aiResult.damageDistribution.low,
      mediumDamage: aiResult.damageDistribution.medium,
      highDamage: aiResult.damageDistribution.high,
      uncertain: aiResult.damageDistribution.uncertain,
      overallDamageRate: aiResult.overallDamageRate,
      damageClassification: aiResult.damageClassification,
      severityLevel: aiResult.severityLevel,
      confidenceScore: aiResult.confidenceScore,
      summary: aiResult.summary,
      recommendations: aiResult.recommendations,
      buildings: aiResult.buildings,
      status: 'COMPLETED',
      requestHash,
      idempotencyKey,
      metadata: {
        provider: aiResult._meta?.provider,
        model: aiResult._meta?.model,
        processingTimeMs: aiResult._meta?.processingTimeMs,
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
