/**
 * ai/forwardChaining.js
 * Module III: Forward Chaining Rule Engine (Data-Driven IF-THEN Reasoning).
 *
 * Simple English explanation:
 * We start with known facts (for example: "colour_synonym" and "same_building").
 * Then we loop through our IF-THEN rules. Whenever all IF conditions of a rule
 * are in our fact set, the rule "fires", adds a new conclusion fact, and we
 * save a readable trace line. We repeat until no new rules can fire.
 */

'use strict';

// Explicit IF-THEN rule base (transparent and easy to explain in a viva)
const RULES = [
  {
    id: 'R1',
    name: 'Exact Item Name Match',
    ifFacts: ['name_exact'],
    thenFact: 'item_strong',
    scoreDelta: 30,
    explanation: 'Both reports use the exact same item name.'
  },
  {
    id: 'R2',
    name: 'Item Synonym Match',
    ifFacts: ['name_synonym'],
    thenFact: 'item_strong',
    scoreDelta: 26,
    explanation: 'The item names are synonyms in our Knowledge Base (e.g., wallet <-> billfold).'
  },
  {
    id: 'R3',
    name: 'Partial Item Name Match',
    ifFacts: ['name_partial'],
    thenFact: 'item_weak',
    scoreDelta: 14,
    explanation: 'The item names share one or more keywords.'
  },
  {
    id: 'R4',
    name: 'Exact Category Match',
    ifFacts: ['category_exact'],
    thenFact: 'category_ok',
    scoreDelta: 15,
    explanation: 'Both items belong to the exact same category.'
  },
  {
    id: 'R5',
    name: 'Related Category Match',
    ifFacts: ['category_related'],
    thenFact: 'category_possible',
    scoreDelta: 6,
    explanation: 'Categories are closely related (e.g., Electronics <-> Charger / Cable).'
  },
  {
    id: 'R6',
    name: 'Exact Colour Match',
    ifFacts: ['colour_exact'],
    thenFact: 'colour_ok',
    scoreDelta: 20,
    explanation: 'Both reports list the exact same colour.'
  },
  {
    id: 'R7',
    name: 'Colour Synonym Match',
    ifFacts: ['colour_synonym'],
    thenFact: 'colour_ok',
    scoreDelta: 17,
    explanation: 'Both colours belong to the same synonym group (e.g., blue <-> navy blue).'
  },
  {
    id: 'R8',
    name: 'Similar Lighting Colour',
    ifFacts: ['colour_similar'],
    thenFact: 'colour_weak',
    scoreDelta: 6,
    explanation: 'Colours are mildly similar and could be confused under campus lighting.'
  },
  {
    id: 'R9',
    name: 'Exact Location Match',
    ifFacts: ['location_exact'],
    thenFact: 'location_ok',
    scoreDelta: 20,
    explanation: 'Found at the exact same location string as last seen.'
  },
  {
    id: 'R10',
    name: 'Same Building (Hierarchy Match)',
    ifFacts: ['location_same_building'],
    thenFact: 'location_ok',
    scoreDelta: 17,
    explanation: 'Location hierarchy maps both places to the same campus building.'
  },
  {
    id: 'R11',
    name: 'Same Campus Zone',
    ifFacts: ['location_same_zone'],
    thenFact: 'location_near',
    scoreDelta: 10,
    explanation: 'Location hierarchy places both spots inside the same campus zone.'
  },
  {
    id: 'R12',
    name: 'Same-Day Report',
    ifFacts: ['date_same_day'],
    thenFact: 'date_ok',
    scoreDelta: 15,
    explanation: 'Item was found on the same day it was reported lost.'
  },
  {
    id: 'R13',
    name: 'Within 3 Days',
    ifFacts: ['date_within_3_days'],
    thenFact: 'date_ok',
    scoreDelta: 12,
    explanation: 'Item was found within 3 days after it was lost.'
  },
  {
    id: 'R14',
    name: 'Within 7 Days',
    ifFacts: ['date_within_7_days'],
    thenFact: 'date_recent',
    scoreDelta: 8,
    explanation: 'Item was found within one week after it was lost.'
  },
  {
    id: 'R15',
    name: 'Within 30 Days',
    ifFacts: ['date_within_30_days'],
    thenFact: 'date_recent',
    scoreDelta: 3,
    explanation: 'Item was found within the 30-day window (older match, check carefully).'
  },
  // Negative / penalty facts
  {
    id: 'R16',
    name: 'Category Conflict Penalty',
    ifFacts: ['category_different'],
    thenFact: 'conflict_flag',
    scoreDelta: -20,
    explanation: 'Warning: categories are unrelated; reduce confidence.'
  },
  {
    id: 'R17',
    name: 'Colour Conflict Penalty',
    ifFacts: ['colour_different'],
    thenFact: 'conflict_flag',
    scoreDelta: -18,
    explanation: 'Warning: colours conflict directly; verify carefully.'
  },
  {
    id: 'R18',
    name: 'Impossible Timeline Warning',
    ifFacts: ['date_invalid_order'],
    thenFact: 'conflict_flag',
    scoreDelta: -20,
    explanation: 'Warning: item was reported found more than 1 day BEFORE it was reported lost.'
  },
  // Higher-level chained conclusions (these fire AFTER base rules add facts!)
  {
    id: 'R19',
    name: 'High-Confidence Candidate Match',
    ifFacts: ['item_strong', 'colour_ok', 'location_ok', 'date_ok'],
    thenFact: 'suggest_high_match',
    scoreDelta: 0,
    explanation: 'Chained conclusion: item, colour, location, and date all align strongly.'
  },
  {
    id: 'R20',
    name: 'Moderate Candidate Match (Near Zone)',
    ifFacts: ['item_strong', 'colour_ok', 'location_near'],
    thenFact: 'suggest_moderate_match',
    scoreDelta: 0,
    explanation: 'Chained conclusion: strong item & colour match in the same campus zone.'
  },
  {
    id: 'R21',
    name: 'Moderate Candidate Match (Check Date/Colour)',
    ifFacts: ['item_strong', 'category_ok', 'location_ok'],
    thenFact: 'suggest_moderate_match',
    scoreDelta: 0,
    explanation: 'Chained conclusion: strong item, category, and building match.'
  },
  {
    id: 'R22',
    name: 'Human Review Needed for Conflict',
    ifFacts: ['item_strong', 'conflict_flag'],
    thenFact: 'needs_careful_review',
    scoreDelta: 0,
    explanation: 'Chained conclusion: item name matches, but a conflict flag requires admin review.'
  },
  {
    id: 'R23',
    name: 'Low Evidence (Do Not Auto-Suggest)',
    ifFacts: ['item_strong', 'date_ok'],
    thenFact: 'weak_lead',
    scoreDelta: 0,
    explanation: 'Only item name and date aligned; keep only if probability supports it.'
  }
];

/**
 * Converts discrete match features from knowledgeBase.extractFeatures() into initial facts.
 */
function featuresToFacts(features) {
  const facts = new Set();
  if (features.categoryMatch && features.categoryMatch !== 'missing') {
    facts.add(`category_${features.categoryMatch}`);
  }
  if (features.nameMatch && features.nameMatch !== 'missing') {
    facts.add(`name_${features.nameMatch}`);
  }
  if (features.colourMatch && features.colourMatch !== 'missing') {
    facts.add(`colour_${features.colourMatch}`);
  }
  if (features.locationMatch && features.locationMatch !== 'missing') {
    facts.add(`location_${features.locationMatch}`);
  }
  if (features.dateProximity && features.dateProximity !== 'missing') {
    facts.add(`date_${features.dateProximity}`);
  }
  return facts;
}

/**
 * Runs the forward-chaining loop until no more rules can fire.
 *
 * @param {object} features - Output features object from extractFeatures()
 */
function runForwardChaining(features) {
  const workingMemory = featuresToFacts(features);
  const initialFacts = Array.from(workingMemory);
  const firedRuleIds = new Set();
  const firedRules = [];
  let ruleScore = 0;

  let changed = true;
  let pass = 0;

  // Keep looping until a full pass adds no new conclusions (fixpoint)
  while (changed) {
    changed = false;
    pass++;

    for (const rule of RULES) {
      if (firedRuleIds.has(rule.id)) continue;

      const allConditionsMet = rule.ifFacts.every((f) => workingMemory.has(f));
      if (!allConditionsMet) continue;

      // Fire this rule!
      firedRuleIds.add(rule.id);
      const isNewFact = !workingMemory.has(rule.thenFact);
      workingMemory.add(rule.thenFact);
      ruleScore += rule.scoreDelta;

      firedRules.push({
        pass,
        id: rule.id,
        name: rule.name,
        ifFacts: [...rule.ifFacts],
        thenFact: rule.thenFact,
        scoreDelta: rule.scoreDelta,
        explanation: rule.explanation
      });

      if (isNewFact) {
        changed = true;
      }
    }
  }

  // Clamp total rule score to 0..100 for easy reading
  const clampedScore = Math.max(0, Math.min(100, ruleScore));

  let finalDecision = 'no_match';
  if (workingMemory.has('suggest_high_match') && !workingMemory.has('conflict_flag')) {
    finalDecision = 'high_match';
  } else if (workingMemory.has('suggest_moderate_match') || clampedScore >= 55) {
    finalDecision = 'moderate_match';
  } else if (workingMemory.has('needs_careful_review') || workingMemory.has('weak_lead')) {
    finalDecision = 'review_only';
  }

  return {
    initialFacts,
    derivedFacts: Array.from(workingMemory),
    firedRules,
    passes: pass,
    ruleScore: clampedScore,
    finalDecision
  };
}

module.exports = {
  RULES,
  featuresToFacts,
  runForwardChaining
};
