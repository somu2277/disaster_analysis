const ThermalAnalysis = require('../models/ThermalAnalysis');
const DamageAnalysis = require('../models/DamageAnalysis');
const { serializeThermalRecord, serializeDamageRecord } = require('../utils/analysisSerializer');
const { isDbConnected } = require('../utils/db');

exports.getStats = async (req, res, next) => {
  try {
    const [thermalCount, damageCount, thermalStats, damageStats] = await Promise.all([
      ThermalAnalysis.countDocuments(),
      DamageAnalysis.countDocuments(),
      ThermalAnalysis.aggregate([
        { $group: { _id: null, totalPeopleDetected: { $sum: '$peopleDetected' } } }
      ]),
      DamageAnalysis.aggregate([
        {
          $group: {
            _id: null,
            totalBuildingsAnalyzed: { $sum: '$totalBuildings' },
            totalDamaged: { $sum: '$damagedBuildings' },
            totalHighDamage: { $sum: '$highDamage' },
            avgDamageRate: { $avg: '$overallDamageRate' }
          }
        }
      ])
    ]);

    return res.json({
      thermalAnalyses: thermalCount,
      damageAnalyses: damageCount,
      totalAnalyses: thermalCount + damageCount,
      peopleDetected: thermalStats[0]?.totalPeopleDetected || 0,
      buildingsAnalyzed: damageStats[0]?.totalBuildingsAnalyzed || 0,
      damagedBuildings: damageStats[0]?.totalDamaged || 0,
      highDamageBuildings: damageStats[0]?.totalHighDamage || 0,
      averageDamageRate: damageStats[0]?.avgDamageRate ? damageStats[0].avgDamageRate.toFixed(1) : '0'
    });
  } catch (error) {
    return next(error);
  }
};

exports.getLatestOverview = async (req, res, next) => {
  try {
    const [latestThermalDoc, latestDamageDoc, thermalCount, damageCount] = await Promise.all([
      ThermalAnalysis.findOne({ status: { $ne: 'FAILED' } }).sort({ createdAt: -1 }),
      DamageAnalysis.findOne({ status: { $ne: 'FAILED' } }).sort({ createdAt: -1 }),
      ThermalAnalysis.countDocuments(),
      DamageAnalysis.countDocuments()
    ]);

    const latestThermal = serializeThermalRecord(latestThermalDoc);
    const latestDamage = serializeDamageRecord(latestDamageDoc);

    const timestamps = [latestThermal?.createdAt, latestDamage?.createdAt]
      .filter(Boolean)
      .map((dt) => new Date(dt).getTime())
      .filter(Number.isFinite);

    const lastAnalysisAt = timestamps.length > 0 ? new Date(Math.max(...timestamps)).toISOString() : null;

    return res.json({
      success: true,
      latestThermal,
      latestDamage,
      overview: {
        thermalAnalyses: thermalCount,
        damageAnalyses: damageCount,
        totalAnalyses: thermalCount + damageCount,
        latestThermalStatus: latestThermal ? latestThermal.riskLevel || latestThermal.overallStatus : null,
        latestDamageStatus: latestDamage ? latestDamage.severityLevel || latestDamage.damageClassification : null,
        lastAnalysisAt,
        systemStatus: 'Operational',
        databaseStatus: isDbConnected() ? 'Connected' : 'Disconnected'
      }
    });
  } catch (error) {
    return next(error);
  }
};
