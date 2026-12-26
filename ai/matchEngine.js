/**
 * ai/matchEngine.js
 * Brings together every plain-JS AI module in /ai to evaluate one (lost, found) pair
 * and return the complete "Why this match?" explanation object.
 */

'use strict';

const { extractFeatures } = require('./knowledgeBase');
const { runForwardChaining } = require('./forwardChaining');
const { predict, trainModel } = require('./naiveBayes');
const { SYNTHETIC_TRAINING_SET } = require('./syntheticData');
const { compareSearchAlgorithms } = require('./astar');
const { buildRecoveryPlan, deriveStateFromMatch } = require('./planner');
const { DEFAULT_GOAL_NODE } = require('./campusGraph');

// Default baseline model trained from the clearly-labeled synthetic training set
let cachedBaselineModel = null;
function getBaselineModel() {
  if (!cachedBaselineModel) {
    cachedBaselineModel = trainModel(SYNTHETIC_TRAINING_SET, 'SYNTHETIC');
  }
  return cachedBaselineModel;
}

/**
 * Evaluates a single lost/found pair using:
 * 1. Knowledge Representation (frames, colour synonyms, location hierarchy)
 * 2. Forward Chaining (IF-THEN rules trace)
 * 3. Naive Bayes (match probability + missing-field handling)
 * 4. UCS vs A* search (campus route to Collection Desk)
 * 5. State-Space Planning (report -> match -> verify -> notify -> handover)
 */
function analyzePair(lostItem, foundItem, options = {}) {
  const model = options.model || getBaselineModel();
  const goalNode = options.goalNode || DEFAULT_GOAL_NODE;

  // 1. Knowledge Representation
  const { features, meta } = extractFeatures(lostItem, foundItem);

  // 2. Forward Chaining
  const ruleResult = runForwardChaining(features);

  // 3. Naive Bayes Uncertainty
  const nbResult = predict(model, features);

  // Combined transparent score (0..100) for ranking & CSP optimization
  // Blends Naive Bayes probability (60%) and Forward Chaining rule score (40%)
  const combinedScore = Math.round((nbResult.percent * 0.6 + ruleResult.ruleScore * 0.4) * 10) / 10;

  let confidenceLevel = 'low';
  if (combinedScore >= 78 && ruleResult.finalDecision !== 'no_match') {
    confidenceLevel = 'high';
  } else if (combinedScore >= 52) {
    confidenceLevel = 'moderate';
  }

  // Should we recommend this match to students/admins?
  const isCandidate = combinedScore >= 52;

  // 4. Route Search Comparison (from found item's location to the Collection Desk)
  const routeComparison = compareSearchAlgorithms(meta.foundGraphNode, goalNode);

  // 5. State-Space Plan
  const planState = deriveStateFromMatch({
    matchStatus: options.matchStatus || 'pending',
    notified: options.notified || false,
    handedOver: options.handedOver || false
  });
  const plan = buildRecoveryPlan(planState);

  return {
    features,
    meta,
    combinedScore,
    confidenceLevel,
    isCandidate,
    forwardChaining: ruleResult,
    naiveBayes: nbResult,
    routeComparison,
    plan,
    summary: buildPlainEnglishSummary(lostItem, foundItem, combinedScore, ruleResult, nbResult, routeComparison)
  };
}

function buildPlainEnglishSummary(lostItem, foundItem, score, ruleResult, nbResult, route) {
  const lostName = lostItem.itemName || lostItem.name || 'lost item';
  const foundName = foundItem.itemName || foundItem.name || 'found item';
  const missingNote =
    nbResult.skippedFields.length > 0
      ? ` Missing field(s) skipped cleanly by Naive Bayes: ${nbResult.skippedFields.join(', ')}.`
      : '';

  return (
    `Comparing "${lostName}" with "${foundName}": ` +
    `${ruleResult.firedRules.length} IF-THEN rule(s) fired (rule score ${ruleResult.ruleScore}/100), ` +
    `Naive Bayes match probability is ${nbResult.percent}%, combined score is ${score}/100.${missingNote} ` +
    `Shortest route to Collection Desk is ${route.optimalCostMeters}m ` +
    `(A* expanded ${route.astar.nodesExpanded} nodes vs UCS ${route.ucs.nodesExpanded} nodes).`
  );
}

module.exports = {
  analyzePair,
  getBaselineModel
};
