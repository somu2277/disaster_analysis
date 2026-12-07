const ThermalAnalysis = require('../models/ThermalAnalysis');
const geminiThermalService = require('../services/geminiThermalService');
const { serializeThermalRecord } = require('../utils/analysisSerializer');
const { findRecordByIdOrAnalysisId, computeFilesHash, cleanupFiles } = require('../utils/analysisLookup');
const { saveFilesToDb, deleteStoredImages } = require('../utils/imageStorage');

exports.analyzeThermalImage = async (req, res, next) => {
  const uploadedPath = req.file ? req.file.path : null;
  let persistedFilenames = [];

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

    const aiResult = await geminiThermalService.analyzeThermal(uploadedPath);
    persistedFilenames = await saveFilesToDb([req.file]);
    const relativeImagePath = `uploads/${req.file.filename}`;

    const analysis = new ThermalAnalysis({
      imagePath: relativeImagePath,
      peopleDetected: aiResult.peopleDetected,
      people: aiResult.people,
      overallStatus: aiResult.overallStatus,
      riskLevel: aiResult.riskLevel,
      confidenceScore: aiResult.confidenceScore,
      aiExplanation: aiResult.aiExplanation,
      recommendations: aiResult.recommendations,
      status: 'COMPLETED',
      requestHash,
      idempotencyKey,
      metadata: {
        provider: aiResult._meta?.provider,
        model: aiResult._meta?.model,
        processingTimeMs: aiResult._meta?.processingTimeMs,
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
