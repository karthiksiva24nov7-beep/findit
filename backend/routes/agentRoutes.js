'use strict';

const express = require('express');
const agentController = require('../controllers/agentController');
const { protect, verifyCsrf } = require('../middleware/authMiddleware');
const { requireAdmin } = require('../middleware/adminMiddleware');
const {
  objectIdParam,
  claimValidator,
  claimDecisionValidator,
  matchDecisionValidator,
  handoverValidator,
  paginationQuery
} = require('../utils/validators');
const { handleValidation } = require('../middleware/validationMiddleware');

const router = express.Router();

// Publicly readable academic explanations (no private user data!)
router.get('/info', agentController.getAgentInfo);
router.get('/kb', agentController.getKnowledgeBase);
router.get('/route', agentController.compareRoute);

// Everything below requires an authenticated session
router.use(protect);

router.get('/model', agentController.getModelStatus);
router.post('/model/reset', requireAdmin, verifyCsrf, agentController.resetModel);
router.get('/csp', requireAdmin, agentController.getCSPAssignment);
router.post('/analyze', verifyCsrf, agentController.analyze);
router.get('/matches', paginationQuery, handleValidation, agentController.listMatches);
router.get('/matches/:id', objectIdParam('id'), handleValidation, agentController.getMatchById);

// Claims
router.post('/matches/:id/claim', verifyCsrf, objectIdParam('id'), claimValidator, handleValidation, agentController.submitClaim);
router.get('/claims', agentController.listClaims);
router.post('/claims/:id/review', requireAdmin, verifyCsrf, objectIdParam('id'), claimDecisionValidator, handleValidation, agentController.reviewClaim);

// Admin Confirm/Reject (updates Naive Bayes!) & Handover
router.post('/matches/:id/verify', requireAdmin, verifyCsrf, objectIdParam('id'), matchDecisionValidator, handleValidation, agentController.decideMatch);
router.post('/matches/:id/handover', requireAdmin, verifyCsrf, objectIdParam('id'), handoverValidator, handleValidation, agentController.recordHandover);

module.exports = router;
