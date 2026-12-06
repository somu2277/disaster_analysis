const mongoose = require('mongoose');

mongoose.set('bufferCommands', false);

let activeConnectPromise = null;
let lastConnectionError = null;

/**
 * Connect to MongoDB using fast-fail timeouts so requests never hang indefinitely.
 */
async function connectDB() {
  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

  if (activeConnectPromise) {
    return activeConnectPromise;
  }

  const uri = process.env.MONGODB_URI;
  if (!uri) {
    lastConnectionError = new Error('MONGODB_URI environment variable is not configured.');
    throw lastConnectionError;
  }

  activeConnectPromise = mongoose
    .connect(uri, {
      serverSelectionTimeoutMS: 6000,
      connectTimeoutMS: 6000,
      socketTimeoutMS: 25000,
      maxPoolSize: 10
    })
    .then((conn) => {
      lastConnectionError = null;
      return conn.connection;
    })
    .catch((err) => {
      lastConnectionError = err;
      throw err;
    })
    .finally(() => {
      activeConnectPromise = null;
    });

  return activeConnectPromise;
}

/**
 * Check if MongoDB currently holds an active connection.
 */
function isDbConnected() {
  return mongoose.connection.readyState === 1;
}

/**
 * Return the most recent database connection error message, if any.
 */
function getLastDbError() {
  return lastConnectionError ? lastConnectionError.message : null;
}

/**
 * Ensure MongoDB is connected before executing database-backed API handlers.
 */
async function ensureDbConnected(req, res, next) {
  if (isDbConnected()) {
    return next();
  }

  try {
    await connectDB();
    return next();
  } catch (err) {
    console.error('MongoDB unavailable for request:', req.originalUrl, err.message);
    return res.status(503).json({
      success: false,
      code: 'DB_UNAVAILABLE',
      message: 'Database is currently unavailable. Please try again in a moment.'
    });
  }
}

module.exports = {
  connectDB,
  isDbConnected,
  getLastDbError,
  ensureDbConnected
};
