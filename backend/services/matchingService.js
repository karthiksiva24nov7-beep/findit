/**
 * backend/services/matchingService.js
 * Connects MongoDB reports with the plain-JS AI modules in /ai.
 * Creates/updates Match documents with full "Why this match?" explanations
 * and sends real in-app notifications.
 */

'use strict';

const LostItem = require('../models/LostItem');
const FoundItem = require('../models/FoundItem');
const Match = require('../models/Match');
const Notification = require('../models/Notification');
const { analyzePair } = require('../../ai/matchEngine');
const { solveAssignmentCSP } = require('../../ai/csp');
const { instantiateFrame, normalizeColour, getLocationPath, nearestGraphNode } = require('../../ai/knowledgeBase');
const { getCurrentModel } = require('./modelService');
const { logActivity } = require('../utils/activityLogger');

/**
 * Computes normalized metadata using /ai/knowledgeBase.
 */
function buildNormalizedMeta(doc) {
  const frame = instantiateFrame(doc);
  return {
    canonicalName: frame.itemName.toLowerCase(),
    colourGroup: normalizeColour(doc.colour),
    locationPath: getLocationPath(doc.location),
    graphNode: nearestGraphNode(doc.location)
  };
}

async function createNotification({ userId, type, title, message, relatedMatchId = null }) {
  try {
    if (!userId) return null;
    return await Notification.create({
      userId,
      type,
      title: String(title).slice(0, 120),
      message: String(message).slice(0, 600),
      relatedMatchId,
      isRead: false
    });
  } catch (err) {
    console.error('[NOTIFICATION_ERROR]', err.message);
    return null;
  }
}

/**
 * Runs /ai/matchEngine against all active opposite-type items for a single newly submitted
 * or updated report. Saves candidate matches to MongoDB and notifies owners.
 */
async function matchSingleReport(report, type = 'lost', actor = null) {
  const model = await getCurrentModel();
  const oppType = type === 'lost' ? 'found' : 'lost';
  const OppModel = oppType === 'found' ? FoundItem : LostItem;

  const activeOpposites = await OppModel.find({
    status: { $in: ['pending', 'matched', 'claimed'] }
  });

  let created = 0;
  let updated = 0;
  const produced = [];

  for (const opp of activeOpposites) {
    const lostDoc = type === 'lost' ? report : opp;
    const foundDoc = type === 'lost' ? opp : report;

    const analysis = analyzePair(lostDoc, foundDoc, { model });
    if (!analysis.isCandidate) continue;

    const existing = await Match.findOne({ lostItemId: lostDoc._id, foundItemId: foundDoc._id });
    if (existing) {
      // Never overwrite confirmed/rejected/handed_over human decisions
      if (existing.verificationStatus === 'pending') {
        existing.matchingScore = analysis.combinedScore;
        existing.confidenceLevel = analysis.confidenceLevel;
        existing.features = analysis.features;
        existing.ruleScore = analysis.forwardChaining.ruleScore;
        existing.firedRules = analysis.forwardChaining.firedRules;
        existing.derivedFacts = analysis.forwardChaining.derivedFacts;
        existing.naiveBayesProbability = analysis.naiveBayes.percent;
        existing.skippedFields = analysis.naiveBayes.skippedFields;
        existing.routeComparison = analysis.routeComparison;
        existing.plan = analysis.plan;
        existing.summary = analysis.summary;
        await existing.save();
        updated++;
      }
      produced.push(existing);
      continue;
    }

    const matchDoc = await Match.create({
      lostItemId: lostDoc._id,
      foundItemId: foundDoc._id,
      matchingScore: analysis.combinedScore,
      confidenceLevel: analysis.confidenceLevel,
      features: analysis.features,
      ruleScore: analysis.forwardChaining.ruleScore,
      firedRules: analysis.forwardChaining.firedRules,
      derivedFacts: analysis.forwardChaining.derivedFacts,
      naiveBayesProbability: analysis.naiveBayes.percent,
      skippedFields: analysis.naiveBayes.skippedFields,
      routeComparison: analysis.routeComparison,
      plan: analysis.plan,
      summary: analysis.summary,
      verificationStatus: 'pending'
    });

    if (lostDoc.status === 'pending') {
      lostDoc.status = 'matched';
      await lostDoc.save();
    }
    if (foundDoc.status === 'pending') {
      foundDoc.status = 'matched';
      await foundDoc.save();
    }

    // Notify both owners (without ever exposing privateDetail!)
    await createNotification({
      userId: lostDoc.reportedBy,
      type: 'match_found',
      title: `Possible Match (${analysis.combinedScore}%)`,
      message: `FindIt AI found a ${analysis.confidenceLevel}-confidence match for your lost "${lostDoc.itemName}". Review "Why this match?" and submit a claim.`,
      relatedMatchId: matchDoc._id
    });
    if (foundDoc.reportedBy.toString() !== lostDoc.reportedBy.toString()) {
      await createNotification({
        userId: foundDoc.reportedBy,
        type: 'match_found',
        title: `Possible Owner Match (${analysis.combinedScore}%)`,
        message: `Your found "${foundDoc.itemName}" may match a student's lost report. An admin will verify any claim before handover.`,
        relatedMatchId: matchDoc._id
      });
    }

    created++;
    produced.push(matchDoc);
  }

  await logActivity({
    action: actor ? 'AGENT_ANALYSIS' : 'AGENT_AUTO_ANALYSIS',
    actorId: actor ? actor._id : null,
    actorRole: 'agent',
    description: `Analyzed ${type} item "${report.itemName}": scanned ${activeOpposites.length} ${oppType} item(s), created ${created} new match(es).`,
    relatedRecordId: report._id,
    relatedModel: type === 'lost' ? 'LostItem' : 'FoundItem',
    metadata: {
      reportsAnalyzed: 1,
      comparisonsPerformed: activeOpposites.length,
      newMatches: created,
      updatedMatches: updated
    }
  });

  return {
    reportId: report._id,
    type,
    comparisonsPerformed: activeOpposites.length,
    newMatches: created,
    updatedMatches: updated,
    matches: produced
  };
}

/**
 * Runs /ai/matchEngine across all active lost & found reports and also computes
 * the optimal one-to-one CSP assignment.
 */
async function matchAllReports(actor = null) {
  const model = await getCurrentModel();
  const [lostReports, foundReports] = await Promise.all([
    LostItem.find({ status: { $in: ['pending', 'matched', 'claimed'] } }),
    FoundItem.find({ status: { $in: ['pending', 'matched', 'claimed'] } })
  ]);

  let comparisons = 0;
  let newMatches = 0;
  let updatedMatches = 0;
  const candidatePairs = [];

  for (const lost of lostReports) {
    for (const found of foundReports) {
      comparisons++;
      const analysis = analyzePair(lost, found, { model });
      if (!analysis.isCandidate) continue;

      candidatePairs.push({
        lostId: lost._id.toString(),
        foundId: found._id.toString(),
        score: analysis.combinedScore
      });

      const existing = await Match.findOne({ lostItemId: lost._id, foundItemId: found._id });
      if (existing) {
        if (existing.verificationStatus === 'pending') {
          existing.matchingScore = analysis.combinedScore;
          existing.confidenceLevel = analysis.confidenceLevel;
          existing.features = analysis.features;
          existing.ruleScore = analysis.forwardChaining.ruleScore;
          existing.firedRules = analysis.forwardChaining.firedRules;
          existing.derivedFacts = analysis.forwardChaining.derivedFacts;
          existing.naiveBayesProbability = analysis.naiveBayes.percent;
          existing.skippedFields = analysis.naiveBayes.skippedFields;
          existing.routeComparison = analysis.routeComparison;
          existing.plan = analysis.plan;
          existing.summary = analysis.summary;
          await existing.save();
          updatedMatches++;
        }
        continue;
      }

      await Match.create({
        lostItemId: lost._id,
        foundItemId: found._id,
        matchingScore: analysis.combinedScore,
        confidenceLevel: analysis.confidenceLevel,
        features: analysis.features,
        ruleScore: analysis.forwardChaining.ruleScore,
        firedRules: analysis.forwardChaining.firedRules,
        derivedFacts: analysis.forwardChaining.derivedFacts,
        naiveBayesProbability: analysis.naiveBayes.percent,
        skippedFields: analysis.naiveBayes.skippedFields,
        routeComparison: analysis.routeComparison,
        plan: analysis.plan,
        summary: analysis.summary,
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
      newMatches++;
    }
  }

  // Solve optimal one-to-one pairing with CSP Backtracking
  const cspResult = solveAssignmentCSP(
    lostReports.map((l) => l._id.toString()),
    foundReports.map((f) => f._id.toString()),
    candidatePairs,
    52
  );

  await logActivity({
    action: 'AGENT_ANALYSIS',
    actorId: actor ? actor._id : null,
    actorRole: 'agent',
    description: `Full scan: ${lostReports.length} lost × ${foundReports.length} found (${comparisons} comparisons), ${newMatches} new match(es), CSP assigned ${cspResult.assignedCount} unique pair(s).`,
    metadata: {
      reportsAnalyzed: lostReports.length + foundReports.length,
      comparisonsPerformed: comparisons,
      newMatches,
      updatedMatches,
      cspAssigned: cspResult.assignedCount,
      cspTotalScore: cspResult.totalScore
    }
  });

  return {
    lostReportsChecked: lostReports.length,
    foundReportsChecked: foundReports.length,
    comparisonsPerformed: comparisons,
    newMatches,
    updatedMatches,
    csp: cspResult
  };
}

/**
 * Runs live CSP backtracking over current active pending/matched items and enriches
 * each assigned pair with item names for the Admin dashboard.
 */
async function computeLiveCSP() {
  const [lostReports, foundReports, matches] = await Promise.all([
    LostItem.find({ status: { $in: ['pending', 'matched', 'claimed'] } }),
    FoundItem.find({ status: { $in: ['pending', 'matched', 'claimed'] } }),
    Match.find({ verificationStatus: { $in: ['pending', 'confirmed'] } })
  ]);

  const lostMap = new Map(lostReports.map((l) => [l._id.toString(), l]));
  const foundMap = new Map(foundReports.map((f) => [f._id.toString(), f]));

  const candidatePairs = matches
    .filter((m) => lostMap.has(m.lostItemId.toString()) && foundMap.has(m.foundItemId.toString()))
    .map((m) => ({
      lostId: m.lostItemId.toString(),
      foundId: m.foundItemId.toString(),
      score: m.matchingScore,
      matchId: m._id.toString()
    }));

  const csp = solveAssignmentCSP(
    lostReports.map((l) => l._id.toString()),
    foundReports.map((f) => f._id.toString()),
    candidatePairs,
    52
  );

  const enrichedAssignments = csp.assignments.map((a) => {
    const l = lostMap.get(a.lostId);
    const f = foundMap.get(a.foundId);
    const matchEntry = candidatePairs.find((c) => c.lostId === a.lostId && c.foundId === a.foundId);
    return {
      matchId: matchEntry ? matchEntry.matchId : null,
      lostId: a.lostId,
      lostName: l ? l.itemName : a.lostId,
      lostLocation: l ? l.location : '',
      foundId: a.foundId,
      foundName: f ? f.itemName : a.foundId,
      foundLocation: f ? f.location : '',
      score: a.score
    };
  });

  return {
    ...csp,
    assignments: enrichedAssignments,
    unassignedLostNames: csp.unassignedLost.map((id) => lostMap.get(id)?.itemName || id),
    unassignedFoundNames: csp.unassignedFound.map((id) => foundMap.get(id)?.itemName || id)
  };
}

module.exports = {
  buildNormalizedMeta,
  createNotification,
  matchSingleReport,
  matchAllReports,
  computeLiveCSP
};
