const fs = require('fs');
const path = require('path');
const StoredImage = require('../models/StoredImage');
const { cleanupFiles } = require('./analysisLookup');

const SAFE_FILENAME_REGEX = /^[a-zA-Z0-9._-]+$/;

/**
 * Validate and extract a safe basename from a requested image filename.
 */
function getSafeFilename(rawFilename) {
  if (!rawFilename || typeof rawFilename !== 'string') {
    return null;
  }
  const base = path.basename(rawFilename.trim());
  if (!base || !SAFE_FILENAME_REGEX.test(base)) {
    return null;
  }
  return base;
}

/**
 * Persist one or more Multer-uploaded files into MongoDB so they survive ephemeral disk restarts.
 */
async function saveFilesToDb(files = []) {
  const validFiles = (Array.isArray(files) ? files : []).filter((file) => file && file.path && file.filename);
  const savedFilenames = [];

  try {
    for (const file of validFiles) {
      const safeFilename = getSafeFilename(file.filename);
      if (!safeFilename) {
        continue;
      }

      const buffer = await fs.promises.readFile(file.path);
      await StoredImage.findOneAndUpdate(
        { filename: safeFilename },
        {
          filename: safeFilename,
          mimeType: file.mimetype || 'image/jpeg',
          sizeBytes: file.size || buffer.length,
          data: buffer
        },
        { upsert: true, new: true }
      );
      savedFilenames.push(safeFilename);
    }
  } catch (err) {
    await deleteStoredImages(savedFilenames);
    throw err;
  }

  return savedFilenames;
}

/**
 * Best-effort cleanup of stored image binaries if analysis document persistence fails.
 */
async function deleteStoredImages(filenames = []) {
  const cleanNames = (Array.isArray(filenames) ? filenames : [])
    .map(getSafeFilename)
    .filter(Boolean);

  if (cleanNames.length === 0) {
    return;
  }

  try {
    await StoredImage.deleteMany({ filename: { $in: cleanNames } });
  } catch (err) {
    console.warn('Could not roll back stored image documents:', err.message);
  }
}

/**
 * Retrieve an uploaded image buffer from MongoDB and warm the local uploads cache directory.
 */
async function findAndCacheStoredImage(rawFilename, uploadsDir) {
  const safeFilename = getSafeFilename(rawFilename);
  if (!safeFilename) {
    return null;
  }

  const doc = await StoredImage.findOne({ filename: safeFilename });
  if (!doc || !doc.data) {
    return null;
  }

  const buffer = Buffer.isBuffer(doc.data) ? doc.data : Buffer.from(doc.data.buffer || doc.data);

  // Atomically warm ephemeral disk cache so repeat hits can be served by express.static
  if (uploadsDir) {
    const cachePath = path.join(uploadsDir, safeFilename);
    const tempPath = `${cachePath}.${process.pid}.${Date.now()}.tmp`;
    fs.promises
      .mkdir(uploadsDir, { recursive: true })
      .then(() => fs.promises.writeFile(tempPath, buffer))
      .then(() => fs.promises.rename(tempPath, cachePath))
      .catch(() => fs.promises.unlink(tempPath).catch(() => {}));
  }

  return {
    filename: safeFilename,
    mimeType: doc.mimeType || 'image/jpeg',
    buffer
  };
}

/**
 * Reuse stored image paths when already present in MongoDB, or persist newly uploaded files.
 */
async function resolveOrSaveImagePaths(entries = []) {
  const filesToSave = [];
  const redundantPaths = [];
  const resolvedPaths = [];

  for (const entry of entries) {
    const existingPath = entry?.existingPath || null;
    const file = entry?.file || null;
    const existingName = existingPath ? getSafeFilename(existingPath) : null;
    const hasExisting = existingName ? Boolean(await StoredImage.exists({ filename: existingName })) : false;

    if (hasExisting) {
      resolvedPaths.push(`uploads/${existingName}`);
      if (file?.path) {
        redundantPaths.push(file.path);
      }
    } else if (file) {
      filesToSave.push(file);
      resolvedPaths.push(`uploads/${file.filename}`);
    } else {
      resolvedPaths.push(existingPath);
    }
  }

  const persistedFilenames = await saveFilesToDb(filesToSave);
  cleanupFiles(redundantPaths);

  return {
    paths: resolvedPaths,
    persistedFilenames
  };
}

module.exports = {
  getSafeFilename,
  saveFilesToDb,
  deleteStoredImages,
  findAndCacheStoredImage,
  resolveOrSaveImagePaths
};
