/**
 * backend/controllers/adminController.js
 * Admin dashboard statistics, user management, report oversight (with privateDetail
 * visible strictly to verified admins), match listing, and activity audit logs.
 */

'use strict';

const User = require('../models/User');
const LostItem = require('../models/LostItem');
const FoundItem = require('../models/FoundItem');
const Match = require('../models/Match');
const Claim = require('../models/Claim');
const Activity = require('../models/Activity');
const { safeUnlink } = require('../middleware/uploadMiddleware');
const { getModelReport } = require('../services/modelService');
const { logActivity } = require('../utils/activityLogger');
const { escapeRegex } = require('../utils/validators');

async function getDashboard(_req, res, next) {
  try {
    const [
      totalUsers,
      totalLost,
      totalFound,
      totalMatches,
      highMatches,
      confirmedMatches,
      handedOverMatches,
      pendingClaims,
      pendingLost,
      pendingFound,
      lostByCategory,
      foundByCategory,
      recentActivities,
      modelReport
    ] = await Promise.all([
      User.countDocuments(),
      LostItem.countDocuments(),
      FoundItem.countDocuments(),
      Match.countDocuments(),
      Match.countDocuments({ confidenceLevel: 'high' }),
      Match.countDocuments({ verificationStatus: 'confirmed' }),
      Match.countDocuments({ verificationStatus: 'handed_over' }),
      Claim.countDocuments({ status: 'pending' }),
      LostItem.countDocuments({ status: 'pending' }),
      FoundItem.countDocuments({ status: 'pending' }),
      LostItem.aggregate([{ $group: { _id: '$category', count: { $sum: 1 } } }, { $sort: { count: -1 } }]),
      FoundItem.aggregate([{ $group: { _id: '$category', count: { $sum: 1 } } }, { $sort: { count: -1 } }]),
      Activity.find().populate('actorId', 'name username role').sort({ timestamp: -1 }).limit(15),
      getModelReport()
    ]);

    return res.json({
      success: true,
      stats: {
        totalUsers,
        totalLost,
        totalFound,
        totalMatches,
        highConfidenceMatches: highMatches,
        confirmedMatches,
        handedOverMatches,
        pendingClaims,
        pendingReports: pendingLost + pendingFound,
        nbBaselineAccuracy: modelReport.baselineMetrics?.accuracy ?? 0,
        nbCurrentAccuracy: modelReport.currentMetrics?.accuracy ?? 0,
        nbAdminUpdates: modelReport.adminUpdates ?? 0
      },
      charts: {
        lostByCategory,
        foundByCategory,
        statusBreakdown: {
          pending: pendingLost + pendingFound,
          matched: Math.max(0, totalLost + totalFound - (pendingLost + pendingFound) - handedOverMatches * 2),
          handedOver: handedOverMatches * 2
        }
      },
      recentActivities,
      modelReport
    });
  } catch (err) {
    next(err);
  }
}

async function listUsers(req, res, next) {
  try {
    const page = Math.max(1, parseInt(req.query.page || '1', 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit || '20', 10) || 20));
    const skip = (page - 1) * limit;

    const filter = {};
    if (req.query.search) {
      const rx = new RegExp(escapeRegex(req.query.search), 'i');
      filter.$or = [{ name: rx }, { username: rx }, { email: rx }];
    }
    if (req.query.role && ['user', 'admin'].includes(req.query.role)) {
      filter.role = req.query.role;
    }

    const [users, total] = await Promise.all([
      User.find(filter).select('-passwordHash').sort({ createdAt: -1 }).skip(skip).limit(limit),
      User.countDocuments(filter)
    ]);

    const userIds = users.map((u) => u._id);
    const [lostCounts, foundCounts] = await Promise.all([
      LostItem.aggregate([{ $match: { reportedBy: { $in: userIds } } }, { $group: { _id: '$reportedBy', count: { $sum: 1 } } }]),
      FoundItem.aggregate([{ $match: { reportedBy: { $in: userIds } } }, { $group: { _id: '$reportedBy', count: { $sum: 1 } } }])
    ]);

    const lostMap = new Map(lostCounts.map((c) => [c._id.toString(), c.count]));
    const foundMap = new Map(foundCounts.map((c) => [c._id.toString(), c.count]));

    return res.json({
      success: true,
      users: users.map((u) => ({
        ...u.toJSON(),
        lostCount: lostMap.get(u._id.toString()) || 0,
        foundCount: foundMap.get(u._id.toString()) || 0
      })),
      pagination: { page, limit, total, pages: Math.ceil(total / limit) || 1 }
    });
  } catch (err) {
    next(err);
  }
}

async function listReports(req, res, next) {
  try {
    const type = String(req.query.type || 'all').toLowerCase();
    const page = Math.max(1, parseInt(req.query.page || '1', 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit || '20', 10) || 20));
    const skip = (page - 1) * limit;

    const buildFilter = (dateField) => {
      const f = {};
      if (req.query.category && req.query.category !== 'all') f.category = String(req.query.category).trim();
      if (req.query.status && req.query.status !== 'all') f.status = String(req.query.status).trim();
      if (req.query.search) {
        const rx = new RegExp(escapeRegex(req.query.search), 'i');
        f.$or = [{ itemName: rx }, { colour: rx }, { location: rx }, { description: rx }];
      }
      if (req.query.dateFrom) {
        const from = new Date(req.query.dateFrom);
        if (!Number.isNaN(from.getTime())) f[dateField] = { $gte: from };
      }
      return f;
    };

    if (type === 'lost' || type === 'found') {
      const Model = type === 'lost' ? LostItem : FoundItem;
      const filter = buildFilter(type === 'lost' ? 'dateLost' : 'dateFound');
      const [docs, total] = await Promise.all([
        Model.find(filter)
          .select('+privateDetail')
          .populate('reportedBy', 'name username email role')
          .sort({ createdAt: -1 })
          .skip(skip)
          .limit(limit),
        Model.countDocuments(filter)
      ]);
      return res.json({
        success: true,
        reports: docs.map((d) => ({ ...d.toJSON(), reportType: type })),
        pagination: { page, limit, total, pages: Math.ceil(total / limit) || 1 }
      });
    }

    const [lostDocs, foundDocs] = await Promise.all([
      LostItem.find(buildFilter('dateLost')).select('+privateDetail').populate('reportedBy', 'name username email role').sort({ createdAt: -1 }).limit(300),
      FoundItem.find(buildFilter('dateFound')).select('+privateDetail').populate('reportedBy', 'name username email role').sort({ createdAt: -1 }).limit(300)
    ]);

    const combined = [
      ...lostDocs.map((d) => ({ ...d.toJSON(), reportType: 'lost' })),
      ...foundDocs.map((d) => ({ ...d.toJSON(), reportType: 'found' }))
    ].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    return res.json({
      success: true,
      reports: combined.slice(skip, skip + limit),
      pagination: { page, limit, total: combined.length, pages: Math.ceil(combined.length / limit) || 1 }
    });
  } catch (err) {
    next(err);
  }
}

async function deleteReport(req, res, next) {
  try {
    const id = req.params.id;
    const hint = req.query.type || req.body?.type;
    let doc = null;
    let type = null;

    if (hint === 'lost') {
      doc = await LostItem.findById(id);
      type = 'lost';
    } else if (hint === 'found') {
      doc = await FoundItem.findById(id);
      type = 'found';
    } else {
      doc = await LostItem.findById(id);
      if (doc) type = 'lost';
      else {
        doc = await FoundItem.findById(id);
        if (doc) type = 'found';
      }
    }

    if (!doc) return res.status(404).json({ success: false, message: 'Report not found.' });

    const matchField = type === 'lost' ? 'lostItemId' : 'foundItemId';
    const itemName = doc.itemName;
    const imageRef = doc.imageReference;

    await Claim.deleteMany({ [matchField]: doc._id });
    await Match.deleteMany({ [matchField]: doc._id });
    await doc.deleteOne();
    if (imageRef) safeUnlink(imageRef);

    await logActivity({
      action: 'ADMIN_REPORT_DELETED',
      actorId: req.user._id,
      actorRole: 'admin',
      description: `Admin ${req.user.username} deleted ${type} report "${itemName}".`,
      relatedRecordId: id,
      relatedModel: type === 'lost' ? 'LostItem' : 'FoundItem'
    });

    return res.json({ success: true, message: `${type} report deleted.` });
  } catch (err) {
    next(err);
  }
}

async function updateReportStatus(req, res, next) {
  try {
    const id = req.params.id;
    const { status, type: hint } = req.body;
    let doc = null;
    let type = null;

    if (hint === 'lost') {
      doc = await LostItem.findById(id);
      type = 'lost';
    } else if (hint === 'found') {
      doc = await FoundItem.findById(id);
      type = 'found';
    } else {
      doc = await LostItem.findById(id);
      if (doc) type = 'lost';
      else {
        doc = await FoundItem.findById(id);
        if (doc) type = 'found';
      }
    }

    if (!doc) return res.status(404).json({ success: false, message: 'Report not found.' });

    const oldStatus = doc.status;
    doc.status = status;
    await doc.save();

    await logActivity({
      action: 'ADMIN_STATUS_UPDATED',
      actorId: req.user._id,
      actorRole: 'admin',
      description: `Admin ${req.user.username} changed ${type} report "${doc.itemName}" status: ${oldStatus} -> ${status}.`,
      relatedRecordId: doc._id,
      relatedModel: type === 'lost' ? 'LostItem' : 'FoundItem'
    });

    return res.json({ success: true, message: `Status updated to "${status}".`, report: { ...doc.toJSON(), reportType: type } });
  } catch (err) {
    next(err);
  }
}

async function listMatches(req, res, next) {
  try {
    const filter = {};
    if (req.query.confidenceLevel && ['high', 'moderate'].includes(req.query.confidenceLevel)) {
      filter.confidenceLevel = req.query.confidenceLevel;
    }
    if (req.query.verificationStatus && ['pending', 'confirmed', 'rejected', 'handed_over'].includes(req.query.verificationStatus)) {
      filter.verificationStatus = req.query.verificationStatus;
    }
    const matches = await Match.find(filter)
      .populate({ path: 'lostItemId', select: '+privateDetail', populate: { path: 'reportedBy', select: 'name username email' } })
      .populate({ path: 'foundItemId', select: '+privateDetail', populate: { path: 'reportedBy', select: 'name username email' } })
      .populate('verifiedBy', 'name username role')
      .populate('handover.recordedBy', 'name username role')
      .sort({ matchingScore: -1, createdAt: -1 })
      .limit(100);
    return res.json({ success: true, matches });
  } catch (err) {
    next(err);
  }
}

async function listActivities(req, res, next) {
  try {
    const page = Math.max(1, parseInt(req.query.page || '1', 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit || '30', 10) || 30));
    const skip = (page - 1) * limit;

    const filter = {};
    if (req.query.role && ['user', 'admin', 'agent', 'system'].includes(req.query.role)) {
      filter.actorRole = req.query.role;
    }

    const [activities, total] = await Promise.all([
      Activity.find(filter).populate('actorId', 'name username role').sort({ timestamp: -1 }).skip(skip).limit(limit),
      Activity.countDocuments(filter)
    ]);

    return res.json({
      success: true,
      activities,
      pagination: { page, limit, total, pages: Math.ceil(total / limit) || 1 }
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getDashboard,
  listUsers,
  listReports,
  deleteReport,
  updateReportStatus,
  listMatches,
  listActivities
};
