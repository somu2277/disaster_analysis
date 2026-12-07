const crypto = require('crypto');
const fs = require('fs');

const OBJECT_ID_REGEX = /^[a-f\d]{24}$/i;
const ANALYSIS_ID_REGEX = /^(THM|DMG)-[A-Z0-9-]+$/i;

/**
 * Look up a record by MongoDB _id or custom analysisId, validating the identifier format first.
 */
async function findRecordByIdOrAnalysisId(Model, rawId) {
  const id = typeof rawId === 'string' ? rawId.trim() : '';
  if (!id) {
    return { invalidId: true, record: null };
  }

  if (OBJECT_ID_REGEX.test(id)) {
    const record = await Model.findById(id);
    return { invalidId: false, record };
  }

  if (ANALYSIS_ID_REGEX.test(id)) {
    const record = await Model.findOne({ analysisId: id.toUpperCase() });
    return { invalidId: false, record };
  }

  return { invalidId: true, record: null };
}

/**
 * Compute a deterministic SHA-256 hash across uploaded files + analysis type + pipeline version.
 */
function computeFilesHash(filePaths, scopeTag = '') {
  const hash = crypto.createHash('sha256');
  if (scopeTag) {
    hash.update(`scope:${scopeTag}:`);
  }
  for (const filePath of filePaths) {
    if (filePath && fs.existsSync(filePath)) {
      const buf = fs.readFileSync(filePath);
      hash.update(`${buf.length}:`);
      hash.update(buf);
    }
  }
  return hash.digest('hex');
}

/**
 * Safely delete temporary uploaded files if an analysis fails before persistence.
 */
function cleanupFiles(filePaths = []) {
  for (const filePath of filePaths) {
    if (!filePath) continue;
    try {
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    } catch (err) {
      console.warn('Could not clean up temporary file:', filePath, err.message);
    }
  }
}

module.exports = {
  OBJECT_ID_REGEX,
  ANALYSIS_ID_REGEX,
  findRecordByIdOrAnalysisId,
  computeFilesHash,
  cleanupFiles
};
