const LostItem = require('../../models/LostItem');
const FoundItem = require('../../models/FoundItem');
const Match = require('../../models/Match');
const { perceiveReport } = require('./perceptionAgent');
const kb = require('./knowledgeBase');
const { findCandidatesForReport } = require('./searchAgent');
const { compareReports } = require('./matchingAgent');
const { generateReasoning } = require('./reasoningAgent');
const { generateRecommendation } = require('./recommendationAgent');
const { logActivity } = require('../../utils/activityLogger');

/**
 * Runs the complete 8-step intelligent recovery workflow for a single report.
 * Never marks items as resolved automatically; prevents duplicate Match documents.
 */
async function analyzeSingleReport(report, type = 'lost', actor = null) {
  const workflowSteps = [];

  // Step 1: Report received
  workflowSteps.push(`Report received (${type.toUpperCase()}: "${report.itemName}")`);

  // Step 2: Attributes extracted & normalized (Perception Agent)
  const targetPerceived = perceiveReport(report, type);
  const meta = targetPerceived.toMeta();
  report.normalizedMeta = meta;
  await report.save();
  workflowSteps.push(
    `Attributes extracted (concept: ${meta.canonicalName || 'unmapped'}, colour group: ${meta.colourGroup || 'unmapped'}, area: ${meta.canonicalLocation || 'unmapped'})`
  );

  // Step 3: Knowledge base queried & Step 4: Candidate reports retrieved (Search Agent)
  const searchResult = await findCandidatesForReport(targetPerceived);
  workflowSteps.push(`Knowledge base queried (${searchResult.totalPoolScanned} active ${searchResult.searchType} reports scanned)`);
  workflowSteps.push(`Candidate reports retrieved (${searchResult.candidates.length} relevant candidate(s))`);

  let createdMatches = 0;
  let updatedMatches = 0;
  let skippedDuplicates = 0;
  const producedMatches = [];

  // Step 5–8: Compare, score, reason, recommend
  for (const candidate of searchResult.candidates) {
    const lostPerceived = type === 'lost' ? targetPerceived : candidate.perceived;
    const foundPerceived = type === 'lost' ? candidate.perceived : targetPerceived;
    const lostDoc = type === 'lost' ? report : candidate.record;
    const foundDoc = type === 'lost' ? candidate.record : report;

    const evaluation = compareReports(lostPerceived, foundPerceived);
    if (!evaluation.isMatch) continue;

    const reasoning = generateReasoning(lostPerceived, foundPerceived, evaluation);
    const recommendation = generateRecommendation(evaluation);

    const existing = await Match.findOne({
      lostItemId: lostDoc._id,
      foundItemId: foundDoc._id
    });

    if (existing) {
      // Never overwrite a human decision ('verified' / 'rejected')
      if (existing.verificationStatus === 'pending') {
        const changed =
          existing.matchingScore !== evaluation.matchingScore ||
          existing.confidenceLevel !== evaluation.confidenceLevel;
        if (changed) {
          existing.matchingScore = evaluation.matchingScore;
          existing.confidenceLevel = evaluation.confidenceLevel;
          existing.scoreBreakdown = evaluation.scoreBreakdown;
          existing.categoryConsistent = evaluation.categoryConsistent;
          existing.matchingAttributes = evaluation.matchingAttributes;
          existing.nonMatchingAttributes = evaluation.nonMatchingAttributes;
          existing.reasoning = reasoning;
          existing.recommendation = recommendation;
          await existing.save();
          updatedMatches++;
        } else {
          skippedDuplicates++;
        }
      } else {
        skippedDuplicates++;
      }
      producedMatches.push(existing);
      continue;
    }

    const matchDoc = await Match.create({
      lostItemId: lostDoc._id,
      foundItemId: foundDoc._id,
      matchingScore: evaluation.matchingScore,
      confidenceLevel: evaluation.confidenceLevel,
      scoreBreakdown: evaluation.scoreBreakdown,
      categoryConsistent: evaluation.categoryConsistent,
      matchingAttributes: evaluation.matchingAttributes,
      nonMatchingAttributes: evaluation.nonMatchingAttributes,
      reasoning,
      recommendation,
      verificationStatus: 'pending'
    });

    // Update report status from 'pending' -> 'matched' (never auto-resolve!)
    if (lostDoc.status === 'pending') {
      lostDoc.status = 'matched';
      await lostDoc.save();
    }
    if (foundDoc.status === 'pending') {
      foundDoc.status = 'matched';
      await foundDoc.save();
    }

    createdMatches++;
    producedMatches.push(matchDoc);
  }

  workflowSteps.push(`Attributes compared (${searchResult.candidates.length} candidate pair(s))`);
  workflowSteps.push(`Matching scores calculated (threshold >= ${kb.getAgentConfig().moderateThreshold})`);
  workflowSteps.push(`Reasoning generated for ${createdMatches + updatedMatches} match(es)`);
  workflowSteps.push(`Recommendations produced (${createdMatches} new, ${updatedMatches} updated, ${skippedDuplicates} existing)`);

  await logActivity({
    action: actor ? 'AGENT_ANALYSIS' : 'AGENT_AUTO_ANALYSIS',
    actorId: actor ? actor._id : null,
    actorRole: 'agent',
    description: `Analyzed ${type} report "${report.itemName}": ${searchResult.candidates.length} candidate(s) compared, ${createdMatches} new match(es) found.`,
    relatedRecordId: report._id,
    relatedModel: type === 'lost' ? 'LostItem' : 'FoundItem',
    metadata: {
      reportsAnalyzed: 1,
      poolScanned: searchResult.totalPoolScanned,
      comparisonsPerformed: searchResult.candidates.length,
      newMatches: createdMatches,
      updatedMatches,
      skippedDuplicates,
      workflowSteps
    }
  });

  return {
    reportId: report._id,
    type,
    poolScanned: searchResult.totalPoolScanned,
    comparisonsPerformed: searchResult.candidates.length,
    newMatches: createdMatches,
    updatedMatches,
    skippedDuplicates,
    workflowSteps,
    matches: producedMatches
  };
}

/**
 * Analyzes all active (pending/matched) lost reports against active found reports.
 */
async function analyzeAllReports(actor = null) {
  const lostReports = await LostItem.find({ status: { $in: ['pending', 'matched'] } });
  const foundReports = await FoundItem.find({ status: { $in: ['pending', 'matched'] } });

  let totalComparisons = 0;
  let totalNewMatches = 0;
  let totalUpdatedMatches = 0;
  let totalSkippedDuplicates = 0;

  for (const lost of lostReports) {
    const lostPerceived = perceiveReport(lost, 'lost');
    lost.normalizedMeta = lostPerceived.toMeta();
    await lost.save();

    for (const found of foundReports) {
      const foundPerceived = perceiveReport(found, 'found');
      const sameCategory = kb.areCategoriesConsistent(lostPerceived.category, foundPerceived.category);
      const relatedCategory = kb.areCategoriesRelated(lostPerceived.category, foundPerceived.category);
      const sameCanon =
        lostPerceived.normalized.canonicalName &&
        foundPerceived.normalized.canonicalName &&
        lostPerceived.normalized.canonicalName === foundPerceived.normalized.canonicalName;

      if (!sameCategory && !relatedCategory && !sameCanon) continue;

      totalComparisons++;
      const evaluation = compareReports(lostPerceived, foundPerceived);
      if (!evaluation.isMatch) continue;

      const reasoning = generateReasoning(lostPerceived, foundPerceived, evaluation);
      const recommendation = generateRecommendation(evaluation);

      const existing = await Match.findOne({ lostItemId: lost._id, foundItemId: found._id });
      if (existing) {
        if (existing.verificationStatus === 'pending' && existing.matchingScore !== evaluation.matchingScore) {
          existing.matchingScore = evaluation.matchingScore;
          existing.confidenceLevel = evaluation.confidenceLevel;
          existing.scoreBreakdown = evaluation.scoreBreakdown;
          existing.categoryConsistent = evaluation.categoryConsistent;
          existing.matchingAttributes = evaluation.matchingAttributes;
          existing.nonMatchingAttributes = evaluation.nonMatchingAttributes;
          existing.reasoning = reasoning;
          existing.recommendation = recommendation;
          await existing.save();
          totalUpdatedMatches++;
        } else {
          totalSkippedDuplicates++;
        }
        continue;
      }

      await Match.create({
        lostItemId: lost._id,
        foundItemId: found._id,
        matchingScore: evaluation.matchingScore,
        confidenceLevel: evaluation.confidenceLevel,
        scoreBreakdown: evaluation.scoreBreakdown,
        categoryConsistent: evaluation.categoryConsistent,
        matchingAttributes: evaluation.matchingAttributes,
        nonMatchingAttributes: evaluation.nonMatchingAttributes,
        reasoning,
        recommendation,
        verificationStatus: 'pending'
      });

      if (lost.status === 'pending') {
        lost.status = 'matched';
        await lost.save();
      }
      if (found.status === 'pending') {
        found.status = 'matched';
        await found.save();
      }
      totalNewMatches++;
    }
  }

  const workflowSteps = [
    `Reports received (${lostReports.length} active lost, ${foundReports.length} active found)`,
    'Attributes extracted & normalized via Perception Agent',
    'Knowledge base queried for active records',
    'Candidate pairs filtered by category & canonical concept',
    `Attributes compared (${totalComparisons} pair(s))`,
    `Weighted matching scores calculated (threshold >= ${kb.getAgentConfig().moderateThreshold})`,
    `Reasoning generated (${totalNewMatches + totalUpdatedMatches} updated/new match(es))`,
    `Recommendations produced (${totalNewMatches} new, ${totalUpdatedMatches} updated, ${totalSkippedDuplicates} existing)`
  ];

  await logActivity({
    action: 'AGENT_ANALYSIS',
    actorId: actor ? actor._id : null,
    actorRole: 'agent',
    description: `Full campus analysis: ${lostReports.length} lost & ${foundReports.length} found reports checked, ${totalComparisons} comparisons, ${totalNewMatches} new match(es).`,
    metadata: {
      reportsAnalyzed: lostReports.length + foundReports.length,
      lostCount: lostReports.length,
      foundCount: foundReports.length,
      comparisonsPerformed: totalComparisons,
      newMatches: totalNewMatches,
      updatedMatches: totalUpdatedMatches,
      skippedDuplicates: totalSkippedDuplicates,
      workflowSteps
    }
  });

  return {
    lostReportsChecked: lostReports.length,
    foundReportsChecked: foundReports.length,
    comparisonsPerformed: totalComparisons,
    newMatches: totalNewMatches,
    updatedMatches: totalUpdatedMatches,
    skippedDuplicates: totalSkippedDuplicates,
    workflowSteps
  };
}

module.exports = {
  analyzeSingleReport,
  analyzeAllReports
};
