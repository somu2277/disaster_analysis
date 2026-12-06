const express = require('express');
const router = express.Router();
const dashboardController = require('../controllers/dashboardController');
const { ensureDbConnected } = require('../utils/db');

router.get('/stats', ensureDbConnected, dashboardController.getStats);
router.get('/latest', ensureDbConnected, dashboardController.getLatestOverview);

module.exports = router;
