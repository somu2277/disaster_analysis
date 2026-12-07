const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const { connectDB, isDbConnected, getLastDbError, ensureDbConnected } = require('./utils/db');
const { findAndCacheStoredImage } = require('./utils/imageStorage');

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;
const uploadsDir = path.join(__dirname, 'uploads');

fs.mkdirSync(uploadsDir, { recursive: true });

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use('/uploads', express.static(uploadsDir, { maxAge: '365d' }));
app.get('/uploads/:filename', ensureDbConnected, async (req, res, next) => {
  try {
    const stored = await findAndCacheStoredImage(req.params.filename, uploadsDir);
    if (!stored) {
      res.setHeader('Cache-Control', 'no-store');
      return res.status(404).json({ message: 'Image file unavailable on server.' });
    }

    res.setHeader('Content-Type', stored.mimeType);
    res.setHeader('Content-Length', stored.buffer.length);
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    return res.status(200).send(stored.buffer);
  } catch (error) {
    return next(error);
  }
});

// Initiate MongoDB connection on startup
connectDB()
  .then(() => console.log('MongoDB connected successfully'))
  .catch((err) => console.error('Initial MongoDB connection error:', err.message));

// Health & Root Routes
app.get('/', (req, res) => {
  res.send('AI Disaster Intelligence Platform Backend API is running!');
});

app.get('/api/health', (req, res) => {
  const connected = isDbConnected();
  return res.status(connected ? 200 : 503).json({
    status: connected ? 'ok' : 'degraded',
    database: connected ? 'connected' : 'disconnected',
    databaseError: connected ? null : getLastDbError(),
    uptimeSeconds: Math.round(process.uptime())
  });
});

// Feature Routes
app.use('/api/thermal', require('./routes/thermalRoutes'));
app.use('/api/damage', require('./routes/damageRoutes'));
app.use('/api/dashboard', require('./routes/dashboardRoutes'));
app.use('/api/history', require('./routes/historyRoutes'));

// 404 Handler for unmatched API routes
app.use('/api', (req, res) => {
  res.status(404).json({ message: 'API endpoint not found.' });
});

// Global Error Handler
app.use((err, req, res, next) => {
  console.error('Server error:', err.message);

  if (err instanceof multer.MulterError) {
    return res.status(400).json({ message: err.message });
  }

  if (err.message && err.message.startsWith('Invalid image format')) {
    return res.status(400).json({ message: err.message });
  }

  if (err.name === 'MongooseServerSelectionError' || err.name === 'MongoNetworkError') {
    return res.status(503).json({
      message: 'Database is currently unavailable. Please try again shortly.'
    });
  }

  return res.status(err.statusCode || 500).json({
    message: err.message || 'An unexpected error occurred on the server.'
  });
});

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
