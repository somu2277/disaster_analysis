const ThermalAnalysis = require('../models/ThermalAnalysis');
const geminiThermalService = require('../services/geminiThermalService');
const { DETERMINISTIC_CACHE_VERSION } = require('../services/groqFallbackService');
const { serializeThermalRecord } = require('../utils/analysisSerializer');
const { findRecordByIdOrAnalysisId, computeFilesHash, cleanupFiles } = require('../utils/analysisLookup');
const { saveFilesToDb, deleteStoredImages, resolveOrSaveImagePaths } = require('../utils/imageStorage');

exports.analyzeThermalImage = async (req, res, next) => {
  const uploadedPath = req.file ? req.file.path : null;
  let persistedFilenames = [];
  const startedAt = Date.now();

  try {
    if (!req.file) {
      return res.status(400).json({ message: 'Please upload a thermal image.' });
    }

    const idempotencyKey = (req.get('Idempotency-Key') || '').trim() || undefined;
    if (idempotencyKey) {
      const existingByKey = await ThermalAnalysis.findOne({ idempotencyKey });
      if (existingByKey) {
        cleanupFiles([uploadedPath]);
        return res.status(200).json(serializeThermalRecord(existingByKey));
      }
    }

    const requestHash = computeFilesHash([uploadedPath]);

    // Guard accidental duplicate submissions within 8 seconds without blocking intentional re-tests
    if (!idempotencyKey) {
      const recentCutoff = new Date(Date.now() - 8000);
      const recentDuplicate = await ThermalAnalysis.findOne({
        requestHash,
        createdAt: { $gte: recentCutoff }
      });
      if (recentDuplicate) {
        cleanupFiles([uploadedPath]);
        return res.status(200).json(serializeThermalRecord(recentDuplicate));
      }
    }

    // Reuse prior deterministic result for identical image bytes to guarantee consistent outputs
    const cachedMatch = await ThermalAnalysis.findOne({
      requestHash,
      status: 'COMPLETED',
      'metadata.cacheVersion': DETERMINISTIC_CACHE_VERSION
    }).sort({ createdAt: -1 });

    let prediction;
    let relativeImagePath;

    if (cachedMatch) {
      const cached = cachedMatch.toObject();
      const resolved = await resolveOrSaveImagePaths([
        { existingPath: cached.imagePath, file: req.file }
      ]);
      persistedFilenames = resolved.persistedFilenames;
      relativeImagePath = resolved.paths[0];
      prediction = {
        peopleDetected: cached.peopleDetected,
        people: cached.people,
        overallStatus: cached.overallStatus,
        riskLevel: cached.riskLevel,
        confidenceScore: cached.confidenceScore,
        aiExplanation: cached.aiExplanation,
        recommendations: cached.recommendations,
        _meta: {
          provider: cached.metadata?.provider || 'cached',
          model: cached.metadata?.model || 'deterministic-cache',
          processingTimeMs: Date.now() - startedAt
        }
      };
    } else {
      prediction = await geminiThermalService.analyzeThermal(uploadedPath);
      persistedFilenames = await saveFilesToDb([req.file]);
      relativeImagePath = `uploads/${req.file.filename}`;
    }

    const analysis = new ThermalAnalysis({
      imagePath: relativeImagePath,
      peopleDetected: prediction.peopleDetected,
      people: prediction.people,
      overallStatus: prediction.overallStatus,
      riskLevel: prediction.riskLevel,
      confidenceScore: prediction.confidenceScore,
      aiExplanation: prediction.aiExplanation,
      recommendations: prediction.recommendations,
      status: 'COMPLETED',
      requestHash,
      idempotencyKey,
      metadata: {
        provider: prediction._meta?.provider,
        model: prediction._meta?.model,
        processingTimeMs: prediction._meta?.processingTimeMs,
        cacheVersion: DETERMINISTIC_CACHE_VERSION,
        originalFilename: req.file.originalname,
        fileSizeBytes: req.file.size,
        mimeType: req.file.mimetype
      }
    });

    const saved = await analysis.save();
    return res.status(201).json(serializeThermalRecord(saved));
  } catch (error) {
    await deleteStoredImages(persistedFilenames);
    cleanupFiles([uploadedPath]);
    return next(error);
  }
};

exports.getLatest = async (req, res, next) => {
  try {
    const latest = await ThermalAnalysis.findOne({ status: { $ne: 'FAILED' } }).sort({ createdAt: -1 });
    return res.json({
      success: true,
      record: serializeThermalRecord(latest)
    });
  } catch (error) {
    return next(error);
  }
};

exports.getHistory = async (req, res, next) => {
  try {
    const history = await ThermalAnalysis.find().sort({ createdAt: -1 });
    return res.json(history.map(serializeThermalRecord));
  } catch (error) {
    return next(error);
  }
};

exports.getThermalAnalysisById = async (req, res, next) => {
  try {
    const { invalidId, record } = await findRecordByIdOrAnalysisId(ThermalAnalysis, req.params.id);
    if (invalidId) {
      return res.status(400).json({ message: 'Invalid thermal analysis ID format.' });
    }
    if (!record) {
      return res.status(404).json({ message: 'Thermal analysis not found.' });
    }
    return res.json(serializeThermalRecord(record));
  } catch (error) {
    return next(error);
  }
};
