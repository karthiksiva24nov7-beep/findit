'use strict';

const express = require('express');
const userController = require('../controllers/userController');
const { protect, verifyCsrf } = require('../middleware/authMiddleware');
const { profileUpdateValidator, objectIdParam } = require('../utils/validators');
const { handleValidation } = require('../middleware/validationMiddleware');

const router = express.Router();

router.use(protect);
router.get('/profile', userController.getProfile);
router.put('/profile', verifyCsrf, profileUpdateValidator, handleValidation, userController.updateProfile);
router.get('/notifications', userController.listNotifications);
router.post('/notifications/:id/read', verifyCsrf, objectIdParam('id'), handleValidation, userController.markNotificationRead);
router.post('/notifications/read-all', verifyCsrf, userController.markAllNotificationsRead);

module.exports = router;
