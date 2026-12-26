/**
 * ai/agent.js
 * Module I: Intelligent Agent Specification (PEAS) & Ethical Safeguards.
 *
 * This file documents WHAT our FindIt AI agent is, what it senses,
 * what actions it takes, how we measure success, and how we handle
 * real-world risks like privacy, false claims, and bias.
 */

'use strict';

const AGENT_SPEC = {
  name: 'FindIt AI Campus Lost & Found Agent',
  type: 'Goal-based, Utility-aware, Learning Knowledge-Based Agent',

  // Primary objective the agent tries to achieve
  goal:
    'Maximize accurate, fair, and privacy-safe reunions between lost campus items ' +
    'and their rightful owners, and guide both sides along the shortest campus route ' +
    'to the Lost & Found Collection Desk for verified handover.',

  // Properties of the campus Lost & Found environment
  environment: {
    description: 'College campus lost-and-found portal (students, admins, reports, campus map).',
    observability: 'Partially observable (students may leave fields blank or describe items differently).',
    determinism: 'Stochastic / uncertain (matching relies on noisy human descriptions, handled with Naive Bayes).',
    episodicOrSequential: 'Sequential (report -> match -> verify -> notify -> handover).',
    staticOrDynamic: 'Dynamic (new lost/found reports and claims arrive continuously).',
    discreteOrContinuous: 'Discrete (finite items, categories, rooms, and workflow states).',
    agents: 'Multi-agent (students, administrators, and the FindIt AI agent interact).'
  },

  // PEAS: Inputs (Percepts / Sensors)
  inputs: [
    'Lost item reports (name, category, colour, location, date, description, private identifying detail)',
    'Found item reports (name, category, colour, location, date, description, private identifying detail)',
    'Student claim requests (claim message and verification answer)',
    'Admin Confirm / Reject match decisions (feedback for Naive Bayes learning)',
    'Campus graph distances and Collection Desk location'
  ],

  // PEAS: Actions / Actuators
  actions: [
    'Normalize item attributes using Knowledge Representation frames, colour synonyms, and location hierarchy',
    'Fire IF-THEN Forward Chaining rules to collect match evidence and record a reasoning trace',
    'Compute Naive Bayes match probability while gracefully skipping missing fields',
    'Run CSP Backtracking to assign found items to lost reports without double-booking any item',
    'Find the cheapest campus route to the Collection Desk using UCS and A* search',
    'Generate a state-space plan (report -> match -> verify -> notify -> handover)',
    'Send in-app notifications for suggested matches, claim decisions, and handovers',
    'Update Naive Bayes frequency counts when an admin confirms or rejects a match'
  ],

  // Outputs produced by the agent
  outputs: [
    'Ranked match suggestions with probability score and fired-rule explanation',
    'One-to-one optimal CSP assignment of found items to lost reports',
    'Cheapest route and nodes-expanded comparison (UCS vs A*) to the Collection Desk',
    'Step-by-step recovery plan showing preconditions and effects',
    'In-app notifications and updated Naive Bayes test-set accuracy metrics'
  ],

  // How we measure whether the agent is performing well
  performanceMeasures: [
    'Recovery rate (fraction of lost reports successfully verified and handed over)',
    'Naive Bayes accuracy, precision, and recall on the held-out synthetic test set',
    'Low false-positive rate (wrong matches rejected before wasting student/admin time)',
    'Search efficiency (nodes expanded by A* vs UCS for the same optimal route cost)',
    'Zero double-assignments enforced by the CSP solver',
    'Zero leaks of private identifying details to unauthorized students'
  ],

  // Ethics, fairness, and safety design decisions
  ethicsAndSafety: [
    {
      topic: 'Privacy',
      risk: 'If another student sees the private identifying detail (e.g., sticker text, serial number, card contents), they could submit a fake claim.',
      mitigation:
        'The server strips privateDetail from every response sent to students who do not own the report. ' +
        'Only the report owner and authenticated admins can view it.'
    },
    {
      topic: 'False Claims',
      risk: 'A high match probability or matching colour does not guarantee ownership.',
      mitigation:
        'The agent never auto-resolves or hands over an item. Every claim must pass human admin verification ' +
        'using the private identifying detail before handover is recorded.'
    },
    {
      topic: 'Bias & Transparency',
      risk: 'Hidden black-box models or biased historical decisions could unfairly rank certain reports or areas lower.',
      mitigation:
        'FindIt AI never uses personal attributes (name, gender, department, hostel) as matching features. ' +
        'All decisions expose a full "Why this match?" trace of fired rules, Naive Bayes probabilities, and ' +
        'synthetic training data labels so users can inspect and challenge every suggestion.'
    }
  ]
};

/**
 * Simple helper that summarizes one perceive -> decide -> act cycle.
 */
function describeAgentCycle(perceptSummary) {
  return {
    agent: AGENT_SPEC.name,
    goal: AGENT_SPEC.goal,
    percept: perceptSummary,
    chosenActions: [
      'Normalize attributes with Knowledge Base frames',
      'Apply Forward Chaining IF-THEN rules',
      'Estimate probability with Naive Bayes (skip missing fields)',
      'Solve one-to-one pairing with CSP Backtracking',
      'Compute route to Collection Desk with UCS and A*',
      'Build recovery plan (report -> match -> verify -> notify -> handover)'
    ],
    safetyRule: 'Human admin verification is mandatory before handover; privateDetail stays hidden.'
  };
}

module.exports = {
  AGENT_SPEC,
  describeAgentCycle
};
