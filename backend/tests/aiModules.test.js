/**
 * Unit tests for Stage (a): Plain-JavaScript AI Engine in /ai
 */

'use strict';

const { AGENT_SPEC, describeAgentCycle } = require('../../ai/agent');
const kb = require('../../ai/knowledgeBase');
const graph = require('../../ai/campusGraph');
const { uniformCostSearch } = require('../../ai/ucs');
const { aStarSearch, compareSearchAlgorithms } = require('../../ai/astar');
const { solveAssignmentCSP } = require('../../ai/csp');
const { runForwardChaining } = require('../../ai/forwardChaining');
const nb = require('../../ai/naiveBayes');
const { SYNTHETIC_TRAINING_SET, SYNTHETIC_TEST_SET } = require('../../ai/syntheticData');
const { buildRecoveryPlan, deriveStateFromMatch } = require('../../ai/planner');
const { analyzePair } = require('../../ai/matchEngine');

describe('Stage (a): /ai Engine Unit Tests', () => {
  test('1. Intelligent Agent PEAS specification covers ethics (privacy, false claims, bias)', () => {
    expect(AGENT_SPEC.goal).toBeTruthy();
    expect(AGENT_SPEC.inputs.length).toBeGreaterThanOrEqual(4);
    expect(AGENT_SPEC.actions.length).toBeGreaterThanOrEqual(6);
    expect(AGENT_SPEC.outputs.length).toBeGreaterThanOrEqual(4);
    expect(AGENT_SPEC.performanceMeasures.length).toBeGreaterThanOrEqual(4);
    const topics = AGENT_SPEC.ethicsAndSafety.map((e) => e.topic.toLowerCase());
    expect(topics.some((t) => t.includes('privacy'))).toBe(true);
    expect(topics.some((t) => t.includes('false'))).toBe(true);
    expect(topics.some((t) => t.includes('bias'))).toBe(true);

    const cycle = describeAgentCycle('New black wallet reported');
    expect(cycle.chosenActions.length).toBeGreaterThanOrEqual(5);
  });

  test('2. Knowledge Representation: frames, colour synonyms, location hierarchy', () => {
    const frame = kb.instantiateFrame({ itemName: 'Leather Wallet', category: 'Wallet / Purse', colour: 'Charcoal', location: 'Reading Room' });
    expect(frame.canonicalColour).toBe('black');
    expect(frame.locationPath).toBe('Campus > Library Zone > Central Library');
    expect(frame.slots.material.isDefault).toBe(true);

    expect(kb.compareColours('Blue', 'Navy Blue')).toBe('synonym');
    expect(kb.compareColours('Black', 'Black')).toBe('exact');
    expect(kb.compareColours('Black', 'Red')).toBe('different');
    expect(kb.compareColours('', 'Black')).toBe('missing');

    expect(kb.compareLocations('Reading Room', 'Central Library')).toBe('same_building');
    expect(kb.compareLocations('Academic Block A', 'Computer Lab')).toBe('same_zone');
    expect(kb.compareLocations('Hostel', 'Central Library')).toBe('different');

    expect(kb.compareItemNames('Wallet', 'Leather Billfold')).toBe('synonym');
    expect(kb.compareItemNames('Blue Bottle', 'Water Bottle')).toBe('synonym');
    expect(kb.compareItemNames('', 'Wallet')).toBe('missing');
  });

  test('3. Campus Graph heuristic is strictly admissible & consistent on every edge', () => {
    for (const [u, v, cost] of graph.RAW_EDGES) {
      const a = graph.NODES[u];
      const b = graph.NODES[v];
      const euclid = Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2);
      expect(cost).toBeGreaterThanOrEqual(euclid - 0.01);

      const hU = graph.heuristic(u, graph.DEFAULT_GOAL_NODE);
      const hV = graph.heuristic(v, graph.DEFAULT_GOAL_NODE);
      expect(Math.abs(hU - hV)).toBeLessThanOrEqual(cost + 0.2);
    }
  });

  test('4. UCS and A* return same optimal cost; A* expands <= UCS nodes', () => {
    for (const start of ['MAIN_GATE', 'HOSTEL', 'BLOCK_A', 'LIBRARY', 'ADMIN_BLOCK']) {
      const cmp = compareSearchAlgorithms(start, 'COLLECTION_DESK');
      expect(cmp.ucs.found).toBe(true);
      expect(cmp.astar.found).toBe(true);
      expect(cmp.sameOptimalCost).toBe(true);
      expect(cmp.astar.nodesExpanded).toBeLessThanOrEqual(cmp.ucs.nodesExpanded);
    }

    // Confirm invalid node handled gracefully
    const badUcs = uniformCostSearch('UNKNOWN_PLACE');
    const badAstar = aStarSearch('UNKNOWN_PLACE');
    expect(badUcs.found).toBe(false);
    expect(badAstar.found).toBe(false);
  });

  test('5. CSP with backtracking enforces all-different & maximizes total score (beats greedy)', () => {
    // Classic case where greedy fails:
    // L1 -> F1 (90), L1 -> F2 (85)
    // L2 -> F1 (89), L2 -> F2 (20)
    // Greedy picks (L1, F1)=90 and leaves L2 unassigned (total 90) or (L2,F2) invalid.
    // Optimal CSP picks (L1, F2)=85 and (L2, F1)=89 => total 174!
    const res = solveAssignmentCSP(
      ['L1', 'L2'],
      ['F1', 'F2'],
      [
        { lostId: 'L1', foundId: 'F1', score: 90 },
        { lostId: 'L1', foundId: 'F2', score: 85 },
        { lostId: 'L2', foundId: 'F1', score: 89 },
        { lostId: 'L2', foundId: 'F2', score: 20 }
      ],
      40
    );

    expect(res.constraintSatisfied).toBe(true);
    expect(res.assignedCount).toBe(2);
    expect(res.totalScore).toBe(174);
    expect(res.assignments.find((a) => a.lostId === 'L1').foundId).toBe('F2');
    expect(res.assignments.find((a) => a.lostId === 'L2').foundId).toBe('F1');
  });

  test('6. Forward Chaining fires IF-THEN rules across passes and records trace', () => {
    const today = new Date().toISOString().slice(0, 10);
    const { features } = kb.extractFeatures(
      { itemName: 'Black Wallet', category: 'Wallet / Purse', colour: 'Black', location: 'College Library', dateLost: today },
      { itemName: 'Leather Billfold', category: 'Wallet / Purse', colour: 'Charcoal', location: 'Reading Room', dateFound: today }
    );
    const fc = runForwardChaining(features);
    expect(fc.firedRules.length).toBeGreaterThanOrEqual(5);
    expect(fc.passes).toBeGreaterThanOrEqual(2); // chained rule R19 fires on pass 2!
    expect(fc.derivedFacts).toContain('suggest_high_match');
    expect(fc.finalDecision).toBe('high_match');

    // Check negative conflict rule fires on mismatch
    const neg = runForwardChaining({
      categoryMatch: 'different',
      nameMatch: 'different',
      colourMatch: 'different',
      locationMatch: 'different',
      dateProximity: 'invalid_order'
    });
    expect(neg.derivedFacts).toContain('conflict_flag');
    expect(neg.finalDecision).toBe('no_match');
  });

  test('7. Naive Bayes handles missing fields, learns from feedback, and evaluates synthetic test set', () => {
    const model = nb.trainModel(SYNTHETIC_TRAINING_SET, 'SYNTHETIC');
    const beforeEval = nb.evaluateModel(model, SYNTHETIC_TEST_SET);
    expect(beforeEval.total).toBe(SYNTHETIC_TEST_SET.length);
    expect(beforeEval.accuracy).toBeGreaterThanOrEqual(60);

    // Predict with missing colour and location -> must skip without NaN
    const missingPred = nb.predict(model, {
      categoryMatch: 'exact',
      nameMatch: 'exact',
      colourMatch: 'missing',
      locationMatch: 'missing',
      dateProximity: 'same_day'
    });
    expect(missingPred.handledMissingFields).toBe(true);
    expect(missingPred.skippedFields).toEqual(['colourMatch', 'locationMatch']);
    expect(missingPred.matchProbability).toBeGreaterThan(0.5);
    expect(Number.isNaN(missingPred.matchProbability)).toBe(false);

    // Online learning update from admin Confirm / Reject
    const beforeCount = model.classCounts.match;
    const trickyFeatures = {
      categoryMatch: 'exact',
      nameMatch: 'exact',
      colourMatch: 'similar',
      locationMatch: 'different',
      dateProximity: 'within_7_days'
    };
    const pBefore = nb.predict(model, trickyFeatures).matchProbability;
    nb.updateFromDecision(model, trickyFeatures, true, true);
    nb.updateFromDecision(model, trickyFeatures, true, true);
    const pAfter = nb.predict(model, trickyFeatures).matchProbability;

    expect(model.classCounts.match).toBe(beforeCount + 2);
    expect(model.adminUpdates).toBe(2);
    expect(pAfter).toBeGreaterThan(pBefore);
  });

  test('8. State-Space Planning generates valid precondition->effect sequence', () => {
    const full = buildRecoveryPlan({});
    expect(full.goalReached).toBe(true);
    expect(full.remainingSteps.map((s) => s.name)).toEqual([
      'report',
      'match',
      'verify',
      'notify',
      'handover'
    ]);

    const mid = buildRecoveryPlan(deriveStateFromMatch({ matchStatus: 'pending' }));
    expect(mid.remainingSteps.map((s) => s.name)).toEqual(['verify', 'notify', 'handover']);

    const done = buildRecoveryPlan(deriveStateFromMatch({ matchStatus: 'confirmed', notified: true, handedOver: true }));
    expect(done.remainingSteps).toEqual([]);
  });

  test('9. matchEngine.analyzePair produces complete "Why this match?" explanation', () => {
    const today = new Date().toISOString().slice(0, 10);
    const result = analyzePair(
      { itemName: 'Black Wallet', category: 'Wallet / Purse', colour: 'Black', location: 'College Library', dateLost: today },
      { itemName: 'Black Wallet', category: 'Wallet / Purse', colour: 'Matte Black', location: 'Reading Room', dateFound: today }
    );
    expect(result.isCandidate).toBe(true);
    expect(result.confidenceLevel).toBe('high');
    expect(result.forwardChaining.firedRules.length).toBeGreaterThan(0);
    expect(result.naiveBayes.percent).toBeGreaterThan(80);
    expect(result.routeComparison.astar.found).toBe(true);
    expect(result.plan.timeline.length).toBe(5);
    expect(result.summary).toContain('IF-THEN');
  });
});
