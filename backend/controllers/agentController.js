/**
 * backend/controllers/agentController.js
 * Exposes all /ai modules cleanly via REST API:
 * - PEAS Agent info & ethics
 * - Knowledge Base (frames, colour synonyms, location hierarchy, campus graph)
 * - Live UCS vs A* route comparison
 * - Live CSP Backtracking optimal assignment (admin)
 * - Naive Bayes model counts & accuracy before/after learning
 * - Matches ("Why this match?"), Claim submission, Admin Claim verification,
 *   Admin Confirm/Reject feedback loop, and Handover recording!
 *
 * PRIVACY: privateDetail and verificationProof are NEVER sent to other students.
 */

'use strict';

const LostItem = require('../models/LostItem');
const FoundItem = require('../models/FoundItem');
const Match = require('../models/Match');
const Claim = require('../models/Claim');
const User = require('../models/User');
const { AGENT_SPEC } = require('../../ai/agent');
const { getKnowledgeBaseSnapshot } = require('../../ai/knowledgeBase');
const { getGraphSnapshot, NODES, DEFAULT_GOAL_NODE } = require('../../ai/campusGraph');
const { compareSearchAlgorithms } = require('../../ai/astar');
const { buildRecoveryPlan, deriveStateFromMatch } = require('../../ai/planner');
const { RULES } = require('../../ai/forwardChaining');
const { matchSingleReport, matchAllReports, computeLiveCSP, createNotification } = require('../services/matchingService');
const { applyAdminFeedback, getModelReport, resetModelToBaseline } = require('../services/modelService');
const { logActivity } = require('../utils/activityLogger');

function userOwnsMatchSide(matchDoc, user) {
  const uid = user._id.toString();
  const lostOwner = matchDoc.lostItemId?.reportedBy?._id || matchDoc.lostItemId?.reportedBy;
  const foundOwner = matchDoc.foundItemId?.reportedBy?._id || matchDoc.foundItemId?.reportedBy;
  return (lostOwner && lostOwner.toString() === uid) || (foundOwner && foundOwner.toString() === uid);
}

/**
 * Strips privateDetail & other user's contactDetails when returning a match to a student.
 * Admins see everything needed for verification; owners only see THEIR OWN privateDetail.
 */
function sanitizeMatchForViewer(matchDoc, user) {
  const obj = matchDoc.toObject ? matchDoc.toObject() : { ...matchDoc };
  const isAdmin = user.role === 'admin';
  const uid = user._id.toString();
  const unlockedContact = isAdmin || obj.verificationStatus === 'confirmed' || obj.verificationStatus === 'handed_over';

  for (const side of ['lostItemId', 'foundItemId']) {
    const item = obj[side];
    if (!item) continue;
    const ownerId = item.reportedBy?._id ? item.reportedBy._id.toString() : item.reportedBy?.toString();
    const isOwner = ownerId === uid;

    if (!isAdmin && !isOwner) {
      // Strictly strip privateDetail from other students!
      delete item.privateDetail;
      if (!unlockedContact) delete item.contactDetails;
      item.reportedBy = { name: 'Campus Student' };
    }
  }

  // Always refresh plan dynamically so UI shows live progress
  const planState = deriveStateFromMatch({
    matchStatus: obj.verificationStatus,
    notified: obj.verificationStatus === 'confirmed' || obj.verificationStatus === 'handed_over',
    handedOver: obj.verificationStatus === 'handed_over' || Boolean(obj.handover && obj.handover.recorded)
  });
  obj.plan = buildRecoveryPlan(planState);
  return obj;
}

function getAgentInfo(_req, res) {
  return res.json({
    success: true,
    agent: AGENT_SPEC,
    rulesCount: RULES.length
  });
}

function getKnowledgeBase(_req, res) {
  return res.json({
    success: true,
    knowledgeBase: getKnowledgeBaseSnapshot(),
    graph: getGraphSnapshot(),
    rules: RULES
  });
}

function compareRoute(req, res) {
  const from = String(req.query.from || 'MAIN_GATE').toUpperCase();
  const to = String(req.query.to || DEFAULT_GOAL_NODE).toUpperCase();
  if (!NODES[from] || !NODES[to]) {
    return res.status(400).json({
      success: false,
      message: `Invalid campus graph node. Valid nodes: ${Object.keys(NODES).join(', ')}`
    });
  }
  const comparison = compareSearchAlgorithms(from, to);
  return res.json({ success: true, comparison });
}

async function getModelStatus(_req, res, next) {
  try {
    const report = await getModelReport();
    return res.json({ success: true, model: report });
  } catch (err) {
    next(err);
  }
}

/**
 * Admin-only safe reset: restores Naive Bayes counts to the baseline synthetic training
 * state and clears feedback history so a demo can be repeated cleanly.
 * Also optionally clears Match.learningApplied when requested? No — preserves human audit history;
 * only future Confirm/Reject decisions update the reset counts.
 */
async function resetModel(req, res, next) {
  try {
    const report = await resetModelToBaseline();

    await logActivity({
      action: 'MODEL_RESET_TO_BASELINE',
      actorId: req.user._id,
      actorRole: 'admin',
      description: `Admin ${req.user.username} reset Naive Bayes model to baseline (${report.baselineMetrics.accuracy}% on ${report.testSetSize}-item synthetic test set).`,
      metadata: {
        baselineAccuracy: report.baselineMetrics.accuracy,
        testSetSize: report.testSetSize
      }
    });

    return res.json({
      success: true,
      message: `Naive Bayes model reset to baseline (${report.baselineMetrics.accuracy}% on ${report.testSetSize}-item synthetic test set). Existing reports and match statuses were not modified.`,
      model: report
    });
  } catch (err) {
    next(err);
  }
}

async function getCSPAssignment(_req, res, next) {
  try {
    const csp = await computeLiveCSP();
    return res.json({ success: true, csp });
  } catch (err) {
    next(err);
  }
}

async function analyze(req, res, next) {
  try {
    const { reportId, type } = req.body || {};
    if (reportId && type) {
      if (!['lost', 'found'].includes(type)) {
        return res.status(400).json({ success: false, message: 'Report type must be "lost" or "found".' });
      }
      const Model = type === 'lost' ? LostItem : FoundItem;
      const report = await Model.findById(reportId);
      if (!report) {
        return res.status(404).json({ success: false, message: 'Report not found.' });
      }
      if (req.user.role !== 'admin' && report.reportedBy.toString() !== req.user._id.toString()) {
        return res.status(403).json({ success: false, message: 'Forbidden: only owner or admin can analyze this report.' });
      }
      const result = await matchSingleReport(report, type, req.user);
      return res.json({
        success: true,
        message: `Analysis complete: ${result.newMatches} new match(es) found.`,
        analysis: result
      });
    }

    if (req.user.role === 'admin') {
      const result = await matchAllReports(req.user);
      return res.json({
        success: true,
        message: `Full campus scan complete: ${result.newMatches} new match(es), CSP assigned ${result.csp.assignedCount} unique pair(s).`,
        analysis: result
      });
    }

    // Student: re-scan their own active items
    const [myLost, myFound] = await Promise.all([
      LostItem.find({ reportedBy: req.user._id, status: { $in: ['pending', 'matched', 'claimed'] } }),
      FoundItem.find({ reportedBy: req.user._id, status: { $in: ['pending', 'matched', 'claimed'] } })
    ]);
    let comparisons = 0;
    let newMatches = 0;
    for (const l of myLost) {
      const r = await matchSingleReport(l, 'lost', req.user);
      comparisons += r.comparisonsPerformed;
      newMatches += r.newMatches;
    }
    for (const f of myFound) {
      const r = await matchSingleReport(f, 'found', req.user);
      comparisons += r.comparisonsPerformed;
      newMatches += r.newMatches;
    }
    return res.json({
      success: true,
      message: `Scanned ${myLost.length + myFound.length} report(s): ${newMatches} new match(es) found.`,
      analysis: { comparisonsPerformed: comparisons, newMatches }
    });
  } catch (err) {
    next(err);
  }
}

async function listMatches(req, res, next) {
  try {
    const page = Math.max(1, parseInt(req.query.page || '1', 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit || '30', 10) || 30));
    const skip = (page - 1) * limit;
    const filter = {};

    if (req.user.role !== 'admin') {
      const [myLost, myFound] = await Promise.all([
        LostItem.find({ reportedBy: req.user._id }).select('_id'),
        FoundItem.find({ reportedBy: req.user._id }).select('_id')
      ]);
      filter.$or = [
        { lostItemId: { $in: myLost.map((d) => d._id) } },
        { foundItemId: { $in: myFound.map((d) => d._id) } }
      ];
    }

    if (req.query.confidenceLevel && ['high', 'moderate'].includes(req.query.confidenceLevel)) {
      filter.confidenceLevel = req.query.confidenceLevel;
    }
    if (req.query.verificationStatus && ['pending', 'confirmed', 'rejected', 'handed_over'].includes(req.query.verificationStatus)) {
      filter.verificationStatus = req.query.verificationStatus;
    }
    if (req.query.history === 'true') {
      filter.verificationStatus = { $in: ['confirmed', 'rejected', 'handed_over'] };
    }

    const selectPrivate = req.user.role === 'admin' ? '+privateDetail' : '+privateDetail';
    const [matches, total] = await Promise.all([
      Match.find(filter)
        .populate({
          path: 'lostItemId',
          select: selectPrivate,
          populate: { path: 'reportedBy', select: 'name username email' }
        })
        .populate({
          path: 'foundItemId',
          select: selectPrivate,
          populate: { path: 'reportedBy', select: 'name username email' }
        })
        .populate('verifiedBy', 'name username role')
        .populate('handover.recordedBy', 'name username role')
        .sort({ matchingScore: -1, createdAt: -1 })
        .skip(skip)
        .limit(limit),
      Match.countDocuments(filter)
    ]);

    return res.json({
      success: true,
      matches: matches.map((m) => sanitizeMatchForViewer(m, req.user)),
      pagination: { page, limit, total, pages: Math.ceil(total / limit) || 1 }
    });
  } catch (err) {
    next(err);
  }
}

async function getMatchById(req, res, next) {
  try {
    const match = await Match.findById(req.params.id)
      .populate({
        path: 'lostItemId',
        select: '+privateDetail',
        populate: { path: 'reportedBy', select: 'name username email' }
      })
      .populate({
        path: 'foundItemId',
        select: '+privateDetail',
        populate: { path: 'reportedBy', select: 'name username email' }
      })
      .populate('verifiedBy', 'name username role');

    if (!match) {
      return res.status(404).json({ success: false, message: 'Match not found.' });
    }
    if (req.user.role !== 'admin' && !userOwnsMatchSide(match, req.user)) {
      return res.status(403).json({ success: false, message: 'Forbidden: unauthorized match access.' });
    }

    return res.json({ success: true, match: sanitizeMatchForViewer(match, req.user) });
  } catch (err) {
    next(err);
  }
}

/**
 * Student submits a claim on a suggested match with their ownership proof.
 */
async function submitClaim(req, res, next) {
  try {
    const match = await Match.findById(req.params.id)
      .populate('lostItemId')
      .populate('foundItemId');
    if (!match) {
      return res.status(404).json({ success: false, message: 'Match not found.' });
    }
    if (!userOwnsMatchSide(match, req.user) && req.user.role !== 'admin') {
      return res.status(403).json({ success: false, message: 'You can only claim matches linked to your own report.' });
    }
    if (match.verificationStatus === 'rejected' || match.verificationStatus === 'handed_over') {
      return res.status(400).json({ success: false, message: `This match is already ${match.verificationStatus}.` });
    }

    const existing = await Claim.findOne({ matchId: match._id, claimantId: req.user._id });
    if (existing) {
      return res.status(409).json({ success: false, message: 'You have already submitted a claim for this match.' });
    }

    const claim = await Claim.create({
      matchId: match._id,
      lostItemId: match.lostItemId._id,
      foundItemId: match.foundItemId._id,
      claimantId: req.user._id,
      message: String(req.body.message).trim(),
      verificationProof: String(req.body.verificationProof).trim(),
      status: 'pending'
    });

    if (match.lostItemId.status === 'matched' || match.lostItemId.status === 'pending') {
      match.lostItemId.status = 'claimed';
      await match.lostItemId.save();
    }

    // Notify all admins to review the claim
    const admins = await User.find({ role: 'admin' }).select('_id');
    for (const adm of admins) {
      await createNotification({
        userId: adm._id,
        type: 'claim_submitted',
        title: 'New Ownership Claim Pending',
        message: `${req.user.username} submitted a claim for "${match.lostItemId.itemName}". Verify against privateDetail in the Admin Panel.`,
        relatedMatchId: match._id
      });
    }

    await logActivity({
      action: 'CLAIM_SUBMITTED',
      actorId: req.user._id,
      actorRole: req.user.role,
      description: `${req.user.username} submitted a claim on match "${match.lostItemId.itemName}" ↔ "${match.foundItemId.itemName}".`,
      relatedRecordId: claim._id,
      relatedModel: 'Match'
    });

    return res.status(201).json({
      success: true,
      message: 'Claim submitted! An admin will verify your identifying detail before handover.',
      claim: { _id: claim._id, matchId: claim.matchId, status: claim.status, message: claim.message, createdAt: claim.createdAt }
    });
  } catch (err) {
    next(err);
  }
}

async function listClaims(req, res, next) {
  try {
    const isAdmin = req.user.role === 'admin';
    const filter = isAdmin ? {} : { claimantId: req.user._id };

    const claims = await Claim.find(filter)
      .select(isAdmin ? '+verificationProof' : '+verificationProof')
      .populate('claimantId', 'name username email')
      .populate({ path: 'lostItemId', select: isAdmin ? '+privateDetail' : 'itemName category colour location status' })
      .populate({ path: 'foundItemId', select: isAdmin ? '+privateDetail' : 'itemName category colour location status' })
      .populate('matchId', 'matchingScore confidenceLevel verificationStatus naiveBayesProbability')
      .populate('reviewedBy', 'name username')
      .sort({ createdAt: -1 })
      .limit(100);

    return res.json({ success: true, claims });
  } catch (err) {
    next(err);
  }
}

/**
 * Admin verifies (approves or rejects) a student's claim using privateDetail.
 */
async function reviewClaim(req, res, next) {
  try {
    const { decision, notes } = req.body;
    const claim = await Claim.findById(req.params.id)
      .populate('matchId')
      .populate('lostItemId')
      .populate('foundItemId');
    if (!claim) {
      return res.status(404).json({ success: false, message: 'Claim not found.' });
    }

    claim.status = decision;
    claim.reviewedBy = req.user._id;
    claim.reviewedAt = new Date();
    claim.adminNotes = String(notes || '').trim();
    await claim.save();

    if (decision === 'approved') {
      await createNotification({
        userId: claim.claimantId,
        type: 'claim_approved',
        title: 'Claim Approved!',
        message: `Your claim for "${claim.lostItemId?.itemName || 'item'}" was verified! Visit the Collection Desk (Student Center) for handover.`,
        relatedMatchId: claim.matchId?._id || null
      });
    } else {
      await createNotification({
        userId: claim.claimantId,
        type: 'claim_rejected',
        title: 'Claim Not Verified',
        message: `Your claim for "${claim.lostItemId?.itemName || 'item'}" could not be verified. ${claim.adminNotes || 'Contact the admin desk if you have additional proof.'}`,
        relatedMatchId: claim.matchId?._id || null
      });
    }

    await logActivity({
      action: decision === 'approved' ? 'CLAIM_APPROVED' : 'CLAIM_REJECTED',
      actorId: req.user._id,
      actorRole: 'admin',
      description: `Admin ${req.user.username} ${decision} claim for "${claim.lostItemId?.itemName || 'item'}".`,
      relatedRecordId: claim._id,
      relatedModel: 'Match'
    });

    return res.json({
      success: true,
      message: `Claim ${decision}. Student has been notified.`,
      claim
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Admin Confirms or Rejects a Match!
 * Feeds the decision into Naive Bayes ONLINE LEARNING (persisted in MongoDB),
 * recomputes accuracy on the separate synthetic test set, and notifies students.
 */
async function decideMatch(req, res, next) {
  try {
    const rawDecision = String(req.body.decision || '').trim();
    const decision = rawDecision === 'verified' ? 'confirmed' : rawDecision;
    const notes = String(req.body.notes || '').trim();

    const match = await Match.findById(req.params.id)
      .populate('lostItemId')
      .populate('foundItemId');
    if (!match) {
      return res.status(404).json({ success: false, message: 'Match not found.' });
    }

    match.verificationStatus = decision;
    match.verifiedBy = req.user._id;
    match.verifiedAt = new Date();
    match.verificationNotes = notes;

    // Update item statuses
    if (decision === 'confirmed') {
      if (match.lostItemId) {
        match.lostItemId.status = 'matched';
        await match.lostItemId.save();
      }
      if (match.foundItemId) {
        match.foundItemId.status = 'matched';
        await match.foundItemId.save();
      }
    } else if (decision === 'rejected') {
      for (const [field, doc] of [['lostItemId', match.lostItemId], ['foundItemId', match.foundItemId]]) {
        if (doc && ['matched', 'claimed'].includes(doc.status)) {
          const otherActive = await Match.countDocuments({
            [field]: doc._id,
            _id: { $ne: match._id },
            verificationStatus: { $in: ['pending', 'confirmed'] }
          });
          if (otherActive === 0) {
            doc.status = 'pending';
            await doc.save();
          }
        }
      }
    }

    // Apply online learning to Naive Bayes counts ONCE per match decision
    let learningReport = null;
    if (!match.learningApplied) {
      learningReport = await applyAdminFeedback({
        matchId: match._id,
        features: match.features,
        isConfirmed: decision === 'confirmed',
        adminUsername: req.user.username
      });
      match.learningApplied = true;
    }

    // Refresh state-space plan
    match.plan = buildRecoveryPlan(
      deriveStateFromMatch({
        matchStatus: decision,
        notified: decision === 'confirmed',
        handedOver: false
      })
    );
    await match.save();

    // Send in-app notifications
    if (decision === 'confirmed') {
      const route = match.routeComparison;
      const distText = route ? ` Cheapest route to Collection Desk: ${route.optimalCostMeters}m (A*: ${route.astar.nodesExpanded} nodes vs UCS: ${route.ucs.nodesExpanded}).` : '';
      await createNotification({
        userId: match.lostItemId?.reportedBy,
        type: 'match_confirmed',
        title: 'Match Confirmed by Admin!',
        message: `Admin confirmed the match for "${match.lostItemId?.itemName}". Visit the Collection Desk (Student Center) for handover.${distText}`,
        relatedMatchId: match._id
      });
      if (match.foundItemId && match.foundItemId.reportedBy.toString() !== match.lostItemId?.reportedBy.toString()) {
        await createNotification({
          userId: match.foundItemId.reportedBy,
          type: 'match_confirmed',
          title: 'Found Item Match Confirmed',
          message: `Thank you! Admin confirmed a match for "${match.foundItemId.itemName}". Please drop it at the Collection Desk if not already there.`,
          relatedMatchId: match._id
        });
      }
    } else {
      await createNotification({
        userId: match.lostItemId?.reportedBy,
        type: 'match_rejected',
        title: 'Suggested Match Rejected',
        message: `Admin rejected a suggested match for "${match.lostItemId?.itemName}". The AI agent has updated its Naive Bayes counts from this feedback.`,
        relatedMatchId: match._id
      });
    }

    await logActivity({
      action: decision === 'confirmed' ? 'MATCH_CONFIRMED' : 'MATCH_REJECTED',
      actorId: req.user._id,
      actorRole: 'admin',
      description: `Admin ${req.user.username} ${decision} match (${match.lostItemId?.itemName} ↔ ${match.foundItemId?.itemName})${learningReport ? ` — NB test accuracy: ${learningReport.beforeMetrics.accuracy}% → ${learningReport.afterMetrics.accuracy}%` : ''}.`,
      relatedRecordId: match._id,
      relatedModel: 'Match'
    });

    return res.json({
      success: true,
      message: `Match ${decision}!${learningReport ? ` Naive Bayes updated (test accuracy: ${learningReport.beforeMetrics.accuracy}% → ${learningReport.afterMetrics.accuracy}%).` : ''}`,
      match: sanitizeMatchForViewer(match, req.user),
      learning: learningReport
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Admin records physical item handover — completes the 5-step state-space plan!
 */
async function recordHandover(req, res, next) {
  try {
    const match = await Match.findById(req.params.id)
      .populate('lostItemId')
      .populate('foundItemId');
    if (!match) {
      return res.status(404).json({ success: false, message: 'Match not found.' });
    }
    if (match.verificationStatus !== 'confirmed') {
      return res.status(400).json({
        success: false,
        message: 'You must Confirm the match (precondition: ownership_verified) before recording handover.'
      });
    }

    const recipientName = String(req.body.recipientName).trim();
    const deskLocation = String(req.body.deskLocation || 'Collection Desk (Student Center)').trim();
    const notes = String(req.body.notes || '').trim();

    match.verificationStatus = 'handed_over';
    match.handover = {
      recorded: true,
      recordedBy: req.user._id,
      recordedAt: new Date(),
      recipientName,
      deskLocation,
      notes
    };
    match.plan = buildRecoveryPlan(
      deriveStateFromMatch({ matchStatus: 'confirmed', notified: true, handedOver: true })
    );
    await match.save();

    if (match.lostItemId) {
      match.lostItemId.status = 'handed_over';
      await match.lostItemId.save();
    }
    if (match.foundItemId) {
      match.foundItemId.status = 'handed_over';
      await match.foundItemId.save();
    }

    await createNotification({
      userId: match.lostItemId?.reportedBy,
      type: 'handover_completed',
      title: 'Item Handed Over!',
      message: `"${match.lostItemId?.itemName}" was handed over to ${recipientName} at ${deskLocation}. Case closed!`,
      relatedMatchId: match._id
    });
    if (match.foundItemId && match.foundItemId.reportedBy.toString() !== match.lostItemId?.reportedBy.toString()) {
      await createNotification({
        userId: match.foundItemId.reportedBy,
        type: 'handover_completed',
        title: 'Found Item Returned to Owner',
        message: `Thank you for returning "${match.foundItemId.itemName}"! Handover recorded at ${deskLocation}.`,
        relatedMatchId: match._id
      });
    }

    await logActivity({
      action: 'HANDOVER_RECORDED',
      actorId: req.user._id,
      actorRole: 'admin',
      description: `Admin ${req.user.username} recorded handover of "${match.lostItemId?.itemName}" to ${recipientName} at ${deskLocation}.`,
      relatedRecordId: match._id,
      relatedModel: 'Match'
    });

    return res.json({
      success: true,
      message: `Handover recorded! Recovery plan complete for "${match.lostItemId?.itemName}".`,
      match: sanitizeMatchForViewer(match, req.user)
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getAgentInfo,
  getKnowledgeBase,
  compareRoute,
  getModelStatus,
  resetModel,
  getCSPAssignment,
  analyze,
  listMatches,
  getMatchById,
  submitClaim,
  listClaims,
  reviewClaim,
  decideMatch,
  recordHandover
};
