const express = require('express');
const adminController = require('../controllers/adminController');
const { protect, verifyCsrf } = require('../middleware/authMiddleware');
const { requireAdmin } = require('../middleware/adminMiddleware');
const { objectIdParam, statusUpdateValidator, paginationQuery } = require('../utils/validators');
const { handleValidation } = require('../middleware/validationMiddleware');

const router = express.Router();

// Every admin route requires BOTH valid authentication AND verified admin role from MongoDB
router.use(protect, requireAdmin);

router.get('/dashboard', adminController.getDashboard);
router.get('/users', paginationQuery, handleValidation, adminController.listUsers);
router.get('/reports', paginationQuery, handleValidation, adminController.listReports);
router.delete('/reports/:id', verifyCsrf, objectIdParam('id'), handleValidation, adminController.deleteReport);
router.put(
  '/reports/:id/status',
  verifyCsrf,
  objectIdParam('id'),
  statusUpdateValidator,
  handleValidation,
  adminController.updateReportStatus
);
router.get('/matches', paginationQuery, handleValidation, adminController.listMatches);
router.get('/activities', paginationQuery, handleValidation, adminController.listActivities);

module.exports = router;
