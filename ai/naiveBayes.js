/**
 * ai/naiveBayes.js
 * Module VI & VII: Uncertainty (Naive Bayes) + Learning from Admin Feedback.
 *
 * Simple English explanation:
 * Given evidence features (categoryMatch, nameMatch, colourMatch, locationMatch,
 * dateProximity), Naive Bayes asks:
 *   P(match | features) proportional to P(match) * product P(feature_i | match)
 *   P(no_match | features) proportional to P(no_match) * product P(feature_i | no_match)
 *
 * Key properties:
 * 1. Laplace smoothing (+1) prevents any unseen value from turning probability into 0.
 * 2. Missing fields are simply SKIPPED (marginalized out) instead of crashing or penalizing.
 * 3. Online learning: when an admin clicks Confirm or Reject on a match, we call
 *    updateFromDecision(features, isMatch) to increment the counts and persist them in MongoDB!
 */

'use strict';

// All valid feature names and their allowed discrete values
const FEATURE_SCHEMA = {
  categoryMatch: ['exact', 'related', 'different'],
  nameMatch: ['exact', 'synonym', 'partial', 'different'],
  colourMatch: ['exact', 'synonym', 'similar', 'different'],
  locationMatch: ['exact', 'same_building', 'same_zone', 'different'],
  dateProximity: [
    'same_day',
    'within_3_days',
    'within_7_days',
    'within_30_days',
    'outside_window',
    'invalid_order'
  ]
};

const CLASSES = ['match', 'no_match'];

/**
 * Create a blank Naive Bayes frequency table (all counts start at 0).
 */
function createEmptyModel() {
  const featureCounts = { match: {}, no_match: {} };
  for (const cls of CLASSES) {
    for (const [feature, values] of Object.entries(FEATURE_SCHEMA)) {
      featureCounts[cls][feature] = {};
      for (const val of values) {
        featureCounts[cls][feature][val] = 0;
      }
    }
  }

  return {
    version: 1,
    dataLabel: 'SYNTHETIC',
    classCounts: { match: 0, no_match: 0 },
    featureCounts,
    trainingExamples: 0,
    adminUpdates: 0
  };
}

/**
 * Deep clone a model so "before vs after learning" comparisons never mutate each other.
 */
function cloneModel(model) {
  return JSON.parse(JSON.stringify(model));
}

/**
 * Train / update the model using a single labeled example.
 * Missing fields are simply skipped during counting.
 */
function updateFromDecision(model, features, isMatch, isAdminFeedback = false) {
  const cls = isMatch ? 'match' : 'no_match';
  model.classCounts[cls] = (model.classCounts[cls] || 0) + 1;

  for (const [feature, allowedValues] of Object.entries(FEATURE_SCHEMA)) {
    const val = features[feature];
    if (!val || val === 'missing' || !allowedValues.includes(val)) {
      // Skip missing or unrecognized values safely
      continue;
    }
    model.featureCounts[cls][feature][val] = (model.featureCounts[cls][feature][val] || 0) + 1;
  }

  if (isAdminFeedback) {
    model.adminUpdates = (model.adminUpdates || 0) + 1;
  } else {
    model.trainingExamples = (model.trainingExamples || 0) + 1;
  }
  return model;
}

/**
 * Train a fresh model from an array of { features, label } examples.
 */
function trainModel(examples, labelNote = 'SYNTHETIC') {
  const model = createEmptyModel();
  model.dataLabel = labelNote;
  for (const ex of examples) {
    updateFromDecision(model, ex.features, Boolean(ex.label), false);
  }
  return model;
}

/**
 * Predict P(match | features) using log-probabilities to avoid floating-point underflow.
 * Automatically skips any feature whose value is 'missing' / empty.
 */
function predict(model, features) {
  const totalDocs = (model.classCounts.match || 0) + (model.classCounts.no_match || 0);
  const skippedFields = [];
  const usedFields = [];
  const likelihoods = {};

  // Laplace-smoothed class priors P(match) and P(no_match)
  const logScores = {};
  for (const cls of CLASSES) {
    const prior = ((model.classCounts[cls] || 0) + 1) / (totalDocs + CLASSES.length);
    logScores[cls] = Math.log(prior);
  }

  for (const [feature, allowedValues] of Object.entries(FEATURE_SCHEMA)) {
    const val = features[feature];
    if (!val || val === 'missing' || !allowedValues.includes(val)) {
      skippedFields.push(feature);
      continue;
    }

    usedFields.push({ feature, value: val });
    const k = allowedValues.length; // number of possible values for Laplace smoothing

    const pByClass = {};
    for (const cls of CLASSES) {
      const countsMap = model.featureCounts[cls][feature] || {};
      const observedTotal = Object.values(countsMap).reduce((sum, n) => sum + n, 0);
      const countVal = countsMap[val] || 0;
      const prob = (countVal + 1) / (observedTotal + k);
      logScores[cls] += Math.log(prob);
      pByClass[cls] = Math.round(prob * 1000) / 1000;
    }
    likelihoods[feature] = { value: val, ...pByClass };
  }

  // Softmax (log-sum-exp trick) to turn log-scores back into normalized probabilities
  const maxLog = Math.max(logScores.match, logScores.no_match);
  const expMatch = Math.exp(logScores.match - maxLog);
  const expNoMatch = Math.exp(logScores.no_match - maxLog);
  const matchProbability = expMatch / (expMatch + expNoMatch);

  return {
    matchProbability: Math.round(matchProbability * 1000) / 1000, // 0.000 .. 1.000
    percent: Math.round(matchProbability * 1000) / 10,             // 0.0 .. 100.0%
    predictedMatch: matchProbability >= 0.5,
    usedFields,
    skippedFields,
    likelihoods,
    handledMissingFields: skippedFields.length > 0
  };
}

/**
 * Evaluate model accuracy, precision, recall, and confusion matrix on a separate test set.
 */
function evaluateModel(model, testSet, threshold = 0.5) {
  let tp = 0;
  let fp = 0;
  let tn = 0;
  let fn = 0;
  const details = [];

  for (const ex of testSet) {
    const pred = predict(model, ex.features);
    const predicted = pred.matchProbability >= threshold;
    const actual = Boolean(ex.label);

    if (predicted && actual) tp++;
    else if (predicted && !actual) fp++;
    else if (!predicted && !actual) tn++;
    else fn++;

    details.push({
      id: ex.id || '',
      note: ex.note || '',
      actual,
      predicted,
      correct: predicted === actual,
      probability: pred.percent,
      skippedFields: pred.skippedFields
    });
  }

  const total = testSet.length || 1;
  const accuracy = (tp + tn) / total;
  const precision = tp + fp > 0 ? tp / (tp + fp) : 0;
  const recall = tp + fn > 0 ? tp / (tp + fn) : 0;

  return {
    total: testSet.length,
    correct: tp + tn,
    tp,
    fp,
    tn,
    fn,
    accuracy: Math.round(accuracy * 1000) / 10,   // e.g. 87.5%
    precision: Math.round(precision * 1000) / 10,
    recall: Math.round(recall * 1000) / 10,
    details
  };
}

module.exports = {
  FEATURE_SCHEMA,
  CLASSES,
  createEmptyModel,
  cloneModel,
  updateFromDecision,
  trainModel,
  predict,
  evaluateModel
};
