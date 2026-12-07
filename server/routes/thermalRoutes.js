const express = require('express');
const router = express.Router();
const thermalController = require('../controllers/thermalController');
const upload = require('../middleware/upload');
const { ensureDbConnected } = require('../utils/db');

router.post('/analyze', ensureDbConnected, upload.single('image'), thermalController.analyzeThermalImage);
router.get('/jobs/:jobId', thermalController.getThermalJobStatus);
router.patch('/:id/review', ensureDbConnected, thermalController.submitHumanReview);
router.get('/latest', ensureDbConnected, thermalController.getLatest);
router.get('/history', ensureDbConnected, thermalController.getHistory);
router.get('/:id', ensureDbConnected, thermalController.getThermalAnalysisById);

module.exports = router;
