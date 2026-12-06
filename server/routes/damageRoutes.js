const express = require('express');
const router = express.Router();
const damageController = require('../controllers/damageController');
const upload = require('../middleware/upload');
const { ensureDbConnected } = require('../utils/db');

router.post(
  '/analyze',
  ensureDbConnected,
  upload.fields([
    { name: 'beforeImage', maxCount: 1 },
    { name: 'afterImage', maxCount: 1 }
  ]),
  damageController.analyzeDamage
);
router.get('/latest', ensureDbConnected, damageController.getLatest);
router.get('/history', ensureDbConnected, damageController.getHistory);
router.get('/:id', ensureDbConnected, damageController.getDamageAnalysisById);

module.exports = router;
