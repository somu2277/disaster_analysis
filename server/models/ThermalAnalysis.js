const mongoose = require('mongoose');
const { generateAnalysisId } = require('../utils/analysisSerializer');

const PersonSchema = new mongoose.Schema(
  {
    id: { type: Number, required: true },
    temperature: { type: Number, default: null },
    temperatureAvailable: { type: Boolean, default: false },
    status: {
      type: String,
      enum: ['normal', 'elevated', 'attention', 'unknown'],
      default: 'unknown'
    },
    confidence: { type: Number, required: true },
    bodyRegion: { type: String, required: true },
    explanation: { type: String, required: true }
  },
  { _id: false }
);

const ThermalAnalysisSchema = new mongoose.Schema(
  {
    analysisId: {
      type: String,
      unique: true,
      sparse: true,
      index: true,
      default: () => generateAnalysisId('THM')
    },
    analysisType: { type: String, default: 'thermal' },
    imagePath: { type: String, required: true },
    processedImagePath: { type: String, default: null },
    peopleDetected: { type: Number, required: true, default: 0 },
    people: [PersonSchema],
    overallStatus: { type: String, default: 'normal' },
    riskLevel: {
      type: String,
      enum: ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL', 'UNKNOWN'],
      default: 'LOW'
    },
    confidenceScore: { type: Number, default: null },
    aiExplanation: { type: String },
    recommendations: { type: [String], default: [] },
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
      originalFilename: { type: String },
      fileSizeBytes: { type: Number },
      mimeType: { type: String }
    }
  },
  {
    timestamps: true
  }
);

ThermalAnalysisSchema.index({ createdAt: -1 });

module.exports = mongoose.model('ThermalAnalysis', ThermalAnalysisSchema);
