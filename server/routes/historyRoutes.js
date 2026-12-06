const express = require('express');
const router = express.Router();
const historyController = require('../controllers/historyController');
const { ensureDbConnected } = require('../utils/db');

router.get('/', ensureDbConnected, historyController.getAllHistory);
router.get('/:type/:id/report', ensureDbConnected, historyController.downloadHistoryReport);
router.get('/:type/:id', ensureDbConnected, historyController.getHistoryDetail);
router.get('/:id/report', ensureDbConnected, historyController.downloadHistoryReport);
router.get('/:id', ensureDbConnected, historyController.getHistoryDetail);

module.exports = router;
