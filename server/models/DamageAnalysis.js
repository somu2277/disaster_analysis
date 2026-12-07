const mongoose = require('mongoose');
const { generateAnalysisId } = require('../utils/analysisSerializer');

const BuildingSchema = new mongoose.Schema(
  {
    buildingId: { type: Number, required: true },
    damageLevel: {
      type: String,
      enum: ['NO DAMAGE', 'LOW', 'MEDIUM', 'HIGH', 'UNCERTAIN'],
      required: true
    },
    damageRate: { type: Number, required: true },
    confidence: { type: Number, required: true },
    reason: { type: String, required: true },
    boundingBox: {
      // Optional bounding box coords [ymin, xmin, ymax, xmax] format normalized 0-1
      ymin: Number,
      xmin: Number,
      ymax: Number,
      xmax: Number
    }
  },
  { _id: false }
);

const DamageAnalysisSchema = new mongoose.Schema(
  {
    analysisId: {
      type: String,
      unique: true,
      sparse: true,
      index: true,
      default: () => generateAnalysisId('DMG')
    },
    analysisType: { type: String, default: 'damage' },
    version: { type: Number, default: 1 },
    beforeImagePath: { type: String, required: true },
    afterImagePath: { type: String, required: true },
    processedImagePath: { type: String, default: null },
    totalBuildings: { type: Number, default: 0 },
    damagedBuildings: { type: Number, default: 0 },
    noDamage: { type: Number, default: 0 },
    lowDamage: { type: Number, default: 0 },
    mediumDamage: { type: Number, default: 0 },
    highDamage: { type: Number, default: 0 },
    uncertain: { type: Number, default: 0 },
    overallDamageRate: { type: Number, default: 0 },
    damageClassification: { type: String, default: 'NO VISIBLE DAMAGE' },
    severityLevel: {
      type: String,
      enum: ['NO DAMAGE', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL', 'UNCERTAIN'],
      default: 'NO DAMAGE'
    },
    confidenceScore: { type: Number, default: null },
    summary: { type: String },
    recommendations: { type: [String], default: [] },
    buildings: [BuildingSchema],
    isEstimatedByLlm: { type: Boolean, default: true },
    radiometric: { type: Boolean, default: false },
    isMocked: { type: Boolean, default: false },
    consistencyValidated: { type: Boolean, default: true },
    status: {
      type: String,
      enum: ['COMPLETED', 'FAILED'],
      default: 'COMPLETED'
    },
    requestHash: { type: String, index: true },
    idempotencyKey: { type: String, index: true, sparse: true },
    metadata: {
      provider: { type: String },
      model: { type: String },
      processingTimeMs: { type: Number },
      cacheVersion: { type: String },
      beforeFilename: { type: String },
      afterFilename: { type: String },
      beforeSizeBytes: { type: Number },
      afterSizeBytes: { type: Number }
    }
  },
  {
    timestamps: true
  }
);

DamageAnalysisSchema.index({ createdAt: -1 });

module.exports = mongoose.model('DamageAnalysis', DamageAnalysisSchema);
