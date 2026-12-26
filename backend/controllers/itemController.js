/**
 * backend/controllers/itemController.js
 * CRUD operations for Lost & Found items.
 *
 * PRIVACY RULE: privateDetail is NEVER returned to other students!
 * It is selected ONLY when the viewer is the report's owner OR an authenticated admin.
 */

'use strict';

const path = require('path');
const fs = require('fs');
const LostItem = require('../models/LostItem');
const FoundItem = require('../models/FoundItem');
const Match = require('../models/Match');
const Claim = require('../models/Claim');
const { UPLOAD_DIR, safeUnlink } = require('../middleware/uploadMiddleware');
const { buildNormalizedMeta, matchSingleReport } = require('../services/matchingService');
const { logActivity } = require('../utils/activityLogger');
const { escapeRegex } = require('../utils/validators');

function getModel(type) {
  return type === 'lost' ? LostItem : FoundItem;
}

function getDateField(type) {
  return type === 'lost' ? 'dateLost' : 'dateFound';
}

function isOwner(doc, user) {
  if (!doc || !user) return false;
  const ownerId = doc.reportedBy && doc.reportedBy._id ? doc.reportedBy._id : doc.reportedBy;
  return ownerId && ownerId.toString() === user._id.toString();
}

function createItemHandler(type) {
  const Model = getModel(type);
  const dateField = getDateField(type);

  return async (req, res, next) => {
    try {
      const docData = {
        itemName: String(req.body.itemName).trim(),
        category: String(req.body.category).trim(),
        colour: String(req.body.colour || '').trim(),
        location: String(req.body.location).trim(),
        [dateField]: new Date(req.body[dateField]),
        description: String(req.body.description || '').trim(),
        privateDetail: String(req.body.privateDetail || '').trim(),
        contactDetails: String(req.body.contactDetails || req.user.email).trim(),
        imageReference: req.file ? req.file.filename : null,
        reportedBy: req.user._id,
        status: 'pending',
        isSynthetic: false
      };

      docData.normalizedMeta = buildNormalizedMeta(docData);
      const item = await Model.create(docData);

      await logActivity({
        action: type === 'lost' ? 'LOST_REPORT_CREATED' : 'FOUND_REPORT_CREATED',
        actorId: req.user._id,
        actorRole: req.user.role,
        description: `${req.user.username} reported ${type} item: "${item.itemName}" near ${item.location}.`,
        relatedRecordId: item._id,
        relatedModel: type === 'lost' ? 'LostItem' : 'FoundItem'
      });

      // Trigger the plain-JS /ai matchEngine immediately!
      let agentSummary = null;
      try {
        const result = await matchSingleReport(item, type, null);
        agentSummary = {
          comparisonsPerformed: result.comparisonsPerformed,
          newMatches: result.newMatches
        };
      } catch (agentErr) {
        console.error('[MATCH_ENGINE_AUTO_ERROR]', agentErr.message);
      }

      const freshItem = await Model.findById(item._id)
        .select('+privateDetail')
        .populate('reportedBy', 'name username email role');

      return res.status(201).json({
        success: true,
        message: `${type === 'lost' ? 'Lost' : 'Found'} item report submitted successfully.`,
        item: freshItem,
        agentSummary
      });
    } catch (err) {
      if (req.file) safeUnlink(req.file.filename);
      next(err);
    }
  };
}

function listItemsHandler(type) {
  const Model = getModel(type);
  const dateField = getDateField(type);

  return async (req, res, next) => {
    try {
      const page = Math.max(1, parseInt(req.query.page || '1', 10) || 1);
      const limit = Math.min(100, Math.max(1, parseInt(req.query.limit || '20', 10) || 20));
      const skip = (page - 1) * limit;

      const filter = {};
      if (req.user.role !== 'admin') {
        filter.reportedBy = req.user._id;
      }

      if (req.query.category && req.query.category !== 'all') {
        filter.category = String(req.query.category).trim();
      }
      if (req.query.status && req.query.status !== 'all') {
        filter.status = String(req.query.status).trim();
      }
      if (req.query.search) {
        const rx = new RegExp(escapeRegex(req.query.search), 'i');
        filter.$or = [{ itemName: rx }, { colour: rx }, { location: rx }, { description: rx }];
      }
      if (req.query.dateFrom || req.query.dateTo) {
        filter[dateField] = {};
        if (req.query.dateFrom) {
          const from = new Date(req.query.dateFrom);
          if (!Number.isNaN(from.getTime())) filter[dateField].$gte = from;
        }
        if (req.query.dateTo) {
          const to = new Date(req.query.dateTo);
          if (!Number.isNaN(to.getTime())) {
            to.setHours(23, 59, 59, 999);
            filter[dateField].$lte = to;
          }
        }
      }

      // Only owners and admins see their own privateDetail
      const [items, total] = await Promise.all([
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
        items,
        pagination: { page, limit, total, pages: Math.ceil(total / limit) || 1 }
      });
    } catch (err) {
      next(err);
    }
  };
}

function getItemByIdHandler(type) {
  const Model = getModel(type);

  return async (req, res, next) => {
    try {
      const item = await Model.findById(req.params.id)
        .select('+privateDetail')
        .populate('reportedBy', 'name username email role');
      if (!item) {
        return res.status(404).json({
          success: false,
          message: `${type === 'lost' ? 'Lost' : 'Found'} item report not found.`
        });
      }

      if (req.user.role !== 'admin' && !isOwner(item, req.user)) {
        return res.status(403).json({
          success: false,
          message: 'Forbidden: you do not have permission to view this report.'
        });
      }

      const matchField = type === 'lost' ? 'lostItemId' : 'foundItemId';
      const matches = await Match.find({ [matchField]: item._id })
        .populate('lostItemId', 'itemName category colour location dateLost status')
        .populate('foundItemId', 'itemName category colour location dateFound status')
        .sort({ matchingScore: -1 });

      return res.json({ success: true, item, matches });
    } catch (err) {
      next(err);
    }
  };
}

function updateItemHandler(type) {
  const Model = getModel(type);
  const dateField = getDateField(type);

  return async (req, res, next) => {
    try {
      const item = await Model.findById(req.params.id).select('+privateDetail');
      if (!item) {
        if (req.file) safeUnlink(req.file.filename);
        return res.status(404).json({ success: false, message: 'Report not found.' });
      }

      if (req.user.role !== 'admin' && !isOwner(item, req.user)) {
        if (req.file) safeUnlink(req.file.filename);
        return res.status(403).json({ success: false, message: 'Forbidden: you can only modify your own reports.' });
      }

      const editable = ['itemName', 'category', 'colour', 'location', 'description', 'privateDetail', 'contactDetails'];
      for (const field of editable) {
        if (req.body[field] !== undefined) {
          item[field] = String(req.body[field]).trim();
        }
      }
      if (req.body[dateField] !== undefined) {
        item[dateField] = new Date(req.body[dateField]);
      }
      if (req.body.status !== undefined && (req.user.role === 'admin' || req.body.status === 'closed')) {
        item.status = req.body.status;
      }
      if (req.file) {
        const oldFile = item.imageReference;
        item.imageReference = req.file.filename;
        if (oldFile) safeUnlink(oldFile);
      }

      item.normalizedMeta = buildNormalizedMeta(item);
      await item.save();

      await logActivity({
        action: type === 'lost' ? 'LOST_REPORT_UPDATED' : 'FOUND_REPORT_UPDATED',
        actorId: req.user._id,
        actorRole: req.user.role,
        description: `${req.user.username} updated ${type} report: "${item.itemName}".`,
        relatedRecordId: item._id,
        relatedModel: type === 'lost' ? 'LostItem' : 'FoundItem'
      });

      if (['pending', 'matched', 'claimed'].includes(item.status)) {
        try {
          await matchSingleReport(item, type, null);
        } catch (agentErr) {
          console.error('[MATCH_ENGINE_UPDATE_ERROR]', agentErr.message);
        }
      }

      const updated = await Model.findById(item._id)
        .select('+privateDetail')
        .populate('reportedBy', 'name username email role');
      return res.json({ success: true, message: 'Report updated successfully.', item: updated });
    } catch (err) {
      if (req.file) safeUnlink(req.file.filename);
      next(err);
    }
  };
}

function deleteItemHandler(type) {
  const Model = getModel(type);

  return async (req, res, next) => {
    try {
      const item = await Model.findById(req.params.id);
      if (!item) {
        return res.status(404).json({ success: false, message: 'Report not found.' });
      }
      if (req.user.role !== 'admin' && !isOwner(item, req.user)) {
        return res.status(403).json({ success: false, message: 'Forbidden: you can only delete your own reports.' });
      }

      const matchField = type === 'lost' ? 'lostItemId' : 'foundItemId';
      const itemName = item.itemName;
      const imageRef = item.imageReference;

      await Claim.deleteMany({ [matchField]: item._id });
      await Match.deleteMany({ [matchField]: item._id });
      await item.deleteOne();
      if (imageRef) safeUnlink(imageRef);

      await logActivity({
        action: type === 'lost' ? 'LOST_REPORT_DELETED' : 'FOUND_REPORT_DELETED',
        actorId: req.user._id,
        actorRole: req.user.role,
        description: `${req.user.username} deleted ${type} report: "${itemName}".`,
        relatedRecordId: req.params.id,
        relatedModel: type === 'lost' ? 'LostItem' : 'FoundItem'
      });

      return res.json({ success: true, message: 'Report deleted successfully.' });
    } catch (err) {
      next(err);
    }
  };
}

async function serveUploadedImage(req, res, next) {
  try {
    const filename = path.basename(String(req.params.filename || ''));
    if (!/^[a-f0-9-]{36}\.(jpg|png|webp|gif)$/i.test(filename)) {
      return res.status(400).json({ success: false, message: 'Invalid image reference.' });
    }

    const [lostDoc, foundDoc] = await Promise.all([
      LostItem.findOne({ imageReference: filename }).select('_id reportedBy'),
      FoundItem.findOne({ imageReference: filename }).select('_id reportedBy')
    ]);
    const doc = lostDoc || foundDoc;
    if (!doc) {
      return res.status(404).json({ success: false, message: 'Image record not found.' });
    }

    let authorized = req.user.role === 'admin' || isOwner(doc, req.user);
    if (!authorized) {
      if (lostDoc) {
        const matches = await Match.find({ lostItemId: lostDoc._id }).populate('foundItemId', 'reportedBy');
        authorized = matches.some((m) => m.foundItemId && isOwner(m.foundItemId, req.user));
      } else if (foundDoc) {
        const matches = await Match.find({ foundItemId: foundDoc._id }).populate('lostItemId', 'reportedBy');
        authorized = matches.some((m) => m.lostItemId && isOwner(m.lostItemId, req.user));
      }
    }

    if (!authorized) {
      return res.status(403).json({ success: false, message: 'Forbidden: unauthorized image access.' });
    }

    const fullPath = path.resolve(UPLOAD_DIR, filename);
    if (!fullPath.startsWith(path.resolve(UPLOAD_DIR)) || !fs.existsSync(fullPath)) {
      return res.status(404).json({ success: false, message: 'Image file missing.' });
    }

    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.sendFile(fullPath);
  } catch (err) {
    next(err);
  }
}

module.exports = {
  createLostItem: createItemHandler('lost'),
  listLostItems: listItemsHandler('lost'),
  getLostItem: getItemByIdHandler('lost'),
  updateLostItem: updateItemHandler('lost'),
  deleteLostItem: deleteItemHandler('lost'),
  createFoundItem: createItemHandler('found'),
  listFoundItems: listItemsHandler('found'),
  getFoundItem: getItemByIdHandler('found'),
  updateFoundItem: updateItemHandler('found'),
  deleteFoundItem: deleteItemHandler('found'),
  serveUploadedImage
};
