/**
 * Recommendation Agent: produces concrete next-step recommendations
 * based on heuristic confidence level and category consistency.
 * Never recommends automatically closing a report without human verification.
 */
function generateRecommendation(evaluation) {
  const { confidenceLevel, categoryConsistent, matchingScore } = evaluation;

  if (confidenceLevel === 'high') {
    const caveat = categoryConsistent
      ? ''
      : ' Double-check the item category discrepancy first.';
    return (
      `High-priority human verification recommended (score ${matchingScore}/100). ` +
      `Request ownership proof (unique marks, serial number, contents, or receipt) before releasing the item. ` +
      `Use the "Verify Match" action once confirmed by an administrator or both parties.${caveat}`
    );
  }

  if (confidenceLevel === 'moderate') {
    return (
      `Review manually before contacting the reporter (score ${matchingScore}/100). ` +
      `Compare item descriptions, photos (if attached), and exact timing/location clues to resolve discrepancies. ` +
      `Reject the match if ownership details conflict, or verify only after confirming proof.`
    );
  }

  return 'Score is below the minimum recommendation threshold (65/100). Do not recommend as a match; continue monitoring new reports.';
}

module.exports = { generateRecommendation };
