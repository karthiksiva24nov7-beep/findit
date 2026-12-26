/**
 * backend/services/modelService.js
 * Manages loading, persisting, updating, and evaluating the Naive Bayes model in MongoDB.
 */

'use strict';

const ModelState = require('../models/ModelState');
const nb = require('../../ai/naiveBayes');
const { SYNTHETIC_TRAINING_SET, SYNTHETIC_TEST_SET, DATA_LABEL } = require('../../ai/syntheticData');

const MODEL_KEY = 'naive_bayes_primary';

/**
 * Ensures the ModelState document exists in MongoDB, initialized from the
 * clearly-labeled SYNTHETIC training set and evaluated on the separate SYNTHETIC test set.
 */
async function ensureModelState() {
  let state = await ModelState.findOne({ key: MODEL_KEY });
  if (!state) {
    const trained = nb.trainModel(SYNTHETIC_TRAINING_SET, 'SYNTHETIC');
    const baseline = nb.evaluateModel(trained, SYNTHETIC_TEST_SET);
    state = await ModelState.create({
      key: MODEL_KEY,
      dataLabel: DATA_LABEL,
      modelData: trained,
      baselineMetrics: baseline,
      currentMetrics: baseline,
      feedbackHistory: []
    });
  }
  return state;
}

async function getCurrentModel() {
  const state = await ensureModelState();
  return state.modelData;
}

/**
 * Applies an admin Confirm (true) or Reject (false) decision to the live Naive Bayes counts,
 * re-evaluates accuracy on the held-out SYNTHETIC test set, and saves to MongoDB.
 */
async function applyAdminFeedback({ matchId, features, isConfirmed, adminUsername }) {
  const state = await ensureModelState();
  const modelCopy = nb.cloneModel(state.modelData);
  const beforeMetrics = state.currentMetrics || nb.evaluateModel(modelCopy, SYNTHETIC_TEST_SET);

  // Update frequency table counts from real admin feedback
  nb.updateFromDecision(modelCopy, features, Boolean(isConfirmed), true);

  // Re-evaluate on the SEPARATE held-out synthetic test set (never trained on!)
  const afterMetrics = nb.evaluateModel(modelCopy, SYNTHETIC_TEST_SET);

  state.modelData = modelCopy;
  state.currentMetrics = afterMetrics;
  state.feedbackHistory.push({
    matchId: matchId ? matchId.toString() : null,
    decision: isConfirmed ? 'confirmed' : 'rejected',
    features,
    adminUsername: adminUsername || 'admin',
    accuracyBefore: beforeMetrics.accuracy,
    accuracyAfter: afterMetrics.accuracy,
    timestamp: new Date()
  });

  // Keep recent 100 entries
  if (state.feedbackHistory.length > 100) {
    state.feedbackHistory = state.feedbackHistory.slice(-100);
  }

  state.markModified('modelData');
  state.markModified('currentMetrics');
  state.markModified('feedbackHistory');
  await state.save();

  return {
    dataLabel: state.dataLabel,
    baselineMetrics: state.baselineMetrics,
    beforeMetrics,
    afterMetrics,
    adminUpdates: modelCopy.adminUpdates,
    classCounts: modelCopy.classCounts
  };
}

/**
 * Returns a summary of baseline vs current Naive Bayes accuracy for UI/Admin display.
 */
async function getModelReport() {
  const state = await ensureModelState();
  return {
    dataLabel: state.dataLabel,
    trainingExamples: state.modelData.trainingExamples || SYNTHETIC_TRAINING_SET.length,
    testSetSize: SYNTHETIC_TEST_SET.length,
    adminUpdates: state.modelData.adminUpdates || 0,
    classCounts: state.modelData.classCounts,
    featureCounts: state.modelData.featureCounts,
    baselineMetrics: state.baselineMetrics,
    currentMetrics: state.currentMetrics,
    recentFeedback: (state.feedbackHistory || []).slice(-12).reverse()
  };
}

/**
 * Safely resets the Naive Bayes counts back to the baseline model trained strictly
 * on SYNTHETIC_TRAINING_SET, re-evaluates SYNTHETIC_TEST_SET, and clears feedbackHistory.
 * Leaves all user reports, claims, and match statuses intact.
 */
async function resetModelToBaseline() {
  const trained = nb.trainModel(SYNTHETIC_TRAINING_SET, 'SYNTHETIC');
  const baseline = nb.evaluateModel(trained, SYNTHETIC_TEST_SET);

  let state = await ModelState.findOne({ key: MODEL_KEY });
  if (!state) {
    state = await ModelState.create({
      key: MODEL_KEY,
      dataLabel: DATA_LABEL,
      modelData: trained,
      baselineMetrics: baseline,
      currentMetrics: baseline,
      feedbackHistory: []
    });
  } else {
    state.dataLabel = DATA_LABEL;
    state.modelData = trained;
    state.baselineMetrics = baseline;
    state.currentMetrics = baseline;
    state.feedbackHistory = [];
    state.markModified('modelData');
    state.markModified('baselineMetrics');
    state.markModified('currentMetrics');
    state.markModified('feedbackHistory');
    await state.save();
  }

  return getModelReport();
}

module.exports = {
  ensureModelState,
  getCurrentModel,
  applyAdminFeedback,
  getModelReport,
  resetModelToBaseline
};
