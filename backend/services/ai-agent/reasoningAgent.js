/**
 * Reasoning Agent: generates a transparent, human-readable explanation of why
 * a candidate found item was considered a possible match (or why discrepancies exist).
 * Always clarifies that scores are heuristic matching scores, not statistical probabilities.
 */
function generateReasoning(lostPerceived, foundPerceived, evaluation) {
  const {
    matchingScore,
    confidenceLevel,
    scoreBreakdown,
    details,
    categoryConsistent
  } = evaluation;

  const label =
    confidenceLevel === 'high'
      ? 'High-confidence possible match'
      : 'Moderate-confidence possible match';

  const parts = [];
  parts.push(
    `${label} with a heuristic score of ${matchingScore}/100 ` +
    `(Item Name: ${scoreBreakdown.itemName}/40, Colour: ${scoreBreakdown.colour}/25, ` +
    `Location: ${scoreBreakdown.location}/20, Date Proximity: ${scoreBreakdown.dateProximity}/15).`
  );

  parts.push(`Name analysis: ${details.name}.`);
  parts.push(`Colour analysis: ${details.colour}.`);
  parts.push(`Location analysis: ${details.location}.`);
  parts.push(`Date analysis: ${details.date}.`);

  if (categoryConsistent) {
    parts.push(`Category check passed: both reports belong to "${lostPerceived.category}".`);
  } else {
    parts.push(
      `Category mismatch notice: lost item is categorized as "${lostPerceived.category}" ` +
      `while found item is categorized as "${foundPerceived.category}". Verify item type carefully.`
    );
  }

  parts.push(
    'Note: This score is a transparent rule-based heuristic score, not a calibrated statistical probability. ' +
    'Human verification is strictly required before confirming ownership.'
  );

  return parts.join(' ');
}

module.exports = { generateReasoning };
