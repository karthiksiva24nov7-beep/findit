'use strict';

const express = require('express');
const rateLimit = require('express-rate-limit');
const authController = require('../controllers/authController');
const { protect, verifyCsrf } = require('../middleware/authMiddleware');
const { registerValidator, loginValidator } = require('../utils/validators');
const { handleValidation } = require('../middleware/validationMiddleware');

const router = express.Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: process.env.NODE_ENV === 'test' ? 500 : 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many login attempts. Please wait a few minutes and try again.'
  }
});

router.get('/csrf', authController.getCsrfToken);
router.post('/register', authLimiter, registerValidator, handleValidation, authController.register);
router.post('/login', authLimiter, loginValidator, handleValidation, authController.login);
router.post('/admin/login', authLimiter, loginValidator, handleValidation, authController.adminLogin);
router.post('/logout', verifyCsrf, protect, authController.logout);
router.get('/me', protect, authController.me);

module.exports = router;
