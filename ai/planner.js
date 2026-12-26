/**
 * ai/planner.js
 * Module V: State-Space Planning (STRIPS-style Actions with Preconditions & Effects).
 *
 * Simple English explanation:
 * Recovering a lost item happens in clear steps:
 *   report -> match -> verify -> notify -> handover
 * Each action can ONLY run when its PRECONDITIONS are true in the current world
 * state. Once it runs, its EFFECTS turn new facts true. We use BFS to find the
 * shortest valid plan from any current state to the goal: item_handed_over = true.
 */

'use strict';

// Explicit action definitions with preconditions and effects
const ACTIONS = [
  {
    name: 'report',
    label: 'Report Item',
    preconditions: [],
    effects: ['item_reported'],
    description: 'Student submits lost/found item details (including private identifying detail).'
  },
  {
    name: 'match',
    label: 'AI Match Suggestion',
    preconditions: ['item_reported'],
    effects: ['match_suggested'],
    description: 'Agent applies Knowledge Base, Forward Chaining, Naive Bayes, and CSP to propose a match.'
  },
  {
    name: 'verify',
    label: 'Verify Claim (Admin)',
    preconditions: ['match_suggested'],
    effects: ['ownership_verified'],
    description: 'Admin compares the claim answer against privateDetail and confirms ownership.'
  },
  {
    name: 'notify',
    label: 'Notify Student',
    preconditions: ['ownership_verified'],
    effects: ['parties_notified'],
    description: 'In-app notification sent with the shortest UCS/A* route to the Collection Desk.'
  },
  {
    name: 'handover',
    label: 'Hand Over Item',
    preconditions: ['ownership_verified', 'parties_notified'],
    effects: ['item_handed_over'],
    description: 'Admin records physical handover at the Collection Desk and closes both reports.'
  }
];

const ALL_PROPS = [
  'item_reported',
  'match_suggested',
  'ownership_verified',
  'parties_notified',
  'item_handed_over'
];

function stateKey(stateObj) {
  return ALL_PROPS.map((p) => (stateObj[p] ? '1' : '0')).join('');
}

function preconditionsMet(action, stateObj) {
  return action.preconditions.every((p) => Boolean(stateObj[p]));
}

function applyAction(action, stateObj) {
  const next = { ...stateObj };
  for (const eff of action.effects) {
    next[eff] = true;
  }
  return next;
}

/**
 * Generates a shortest valid plan from currentState to goalProp using BFS state-space search.
 *
 * @param {object} currentState - e.g. { item_reported: true, match_suggested: true }
 * @param {string} goalProp - default 'item_handed_over'
 */
function buildRecoveryPlan(currentState = {}, goalProp = 'item_handed_over') {
  const initial = {};
  for (const p of ALL_PROPS) {
    initial[p] = Boolean(currentState[p]);
  }

  // Always show the full 5-step roadmap with completed vs pending status
  const buildFullTimeline = (remainingSteps) => {
    const remainingNames = new Set(remainingSteps.map((s) => s.name));
    return ACTIONS.map((a) => {
      const done = a.effects.every((e) => Boolean(initial[e]));
      return {
        action: a.name,
        label: a.label,
        preconditions: [...a.preconditions],
        effects: [...a.effects],
        description: a.description,
        status: done ? 'completed' : remainingNames.has(a.name) ? 'pending' : 'skipped'
      };
    });
  };

  if (initial[goalProp]) {
    return {
      goalReached: true,
      initialState: initial,
      goal: goalProp,
      remainingSteps: [],
      timeline: buildFullTimeline([]),
      statesExplored: 1
    };
  }

  const queue = [{ state: initial, plan: [] }];
  const visited = new Set([stateKey(initial)]);
  let statesExplored = 0;

  while (queue.length > 0) {
    const current = queue.shift();
    statesExplored++;

    for (const action of ACTIONS) {
      if (!preconditionsMet(action, current.state)) continue;
      // Skip action if all its effects are already true
      if (action.effects.every((e) => current.state[e])) continue;

      const nextState = applyAction(action, current.state);
      const nextPlan = [
        ...current.plan,
        {
          name: action.name,
          label: action.label,
          preconditions: [...action.preconditions],
          effects: [...action.effects],
          description: action.description
        }
      ];

      if (nextState[goalProp]) {
        return {
          goalReached: true,
          initialState: initial,
          goal: goalProp,
          remainingSteps: nextPlan,
          timeline: buildFullTimeline(nextPlan),
          statesExplored
        };
      }

      const key = stateKey(nextState);
      if (!visited.has(key)) {
        visited.add(key);
        queue.push({ state: nextState, plan: nextPlan });
      }
    }
  }

  return {
    goalReached: false,
    initialState: initial,
    goal: goalProp,
    remainingSteps: [],
    timeline: buildFullTimeline([]),
    statesExplored
  };
}

/**
 * Helper to derive a planner state object directly from match/report statuses.
 */
function deriveStateFromMatch({ matchStatus = 'pending', notified = false, handedOver = false } = {}) {
  const verified = matchStatus === 'confirmed' || matchStatus === 'verified' || handedOver;
  return {
    item_reported: true,
    match_suggested: true,
    ownership_verified: verified,
    parties_notified: Boolean(notified || handedOver),
    item_handed_over: Boolean(handedOver)
  };
}

module.exports = {
  ACTIONS,
  buildRecoveryPlan,
  deriveStateFromMatch
};
