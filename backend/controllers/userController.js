/**
 * backend/controllers/userController.js
 * Profile, live user stats, and in-app notifications.
 */

'use strict';

const User = require('../models/User');
const LostItem = require('../models/LostItem');
const FoundItem = require('../models/FoundItem');
const Match = require('../models/Match');
const Claim = require('../models/Claim');
const Notification = require('../models/Notification');
const Activity = require('../models/Activity');
const { logActivity } = require('../utils/activityLogger');

async function getProfile(req, res, next) {
  try {
    const userId = req.user._id;
    const [
      myLostIds,
      myFoundIds,
      lostCount,
      foundCount,
      resolvedLost,
      resolvedFound,
      claimCount,
      unreadNotifications,
      recentActivities
    ] = await Promise.all([
      LostItem.find({ reportedBy: userId }).select('_id'),
      FoundItem.find({ reportedBy: userId }).select('_id'),
      LostItem.countDocuments({ reportedBy: userId }),
      FoundItem.countDocuments({ reportedBy: userId }),
      LostItem.countDocuments({ reportedBy: userId, status: { $in: ['resolved', 'handed_over'] } }),
      FoundItem.countDocuments({ reportedBy: userId, status: { $in: ['resolved', 'handed_over'] } }),
      Claim.countDocuments({ claimantId: userId }),
      Notification.countDocuments({ userId, isRead: false }),
      Activity.find({ actorId: userId }).sort({ timestamp: -1 }).limit(10)
    ]);

    const matchCount = await Match.countDocuments({
      $or: [
        { lostItemId: { $in: myLostIds.map((d) => d._id) } },
        { foundItemId: { $in: myFoundIds.map((d) => d._id) } }
      ]
    });

    return res.json({
      success: true,
      user: req.user.toJSON(),
      stats: {
        totalLost: lostCount,
        totalFound: foundCount,
        possibleMatches: matchCount,
        myClaims: claimCount,
        unreadNotifications,
        resolvedReports: resolvedLost + resolvedFound
      },
      recentActivities
    });
  } catch (err) {
    next(err);
  }
}

async function updateProfile(req, res, next) {
  try {
    const updates = {};
    if (req.body.name !== undefined) updates.name = String(req.body.name).trim();
    if (req.body.username !== undefined) updates.username = String(req.body.username).trim().toLowerCase();
    if (req.body.email !== undefined) updates.email = String(req.body.email).trim().toLowerCase();

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ success: false, message: 'No valid profile fields provided.' });
    }

    if (updates.username || updates.email) {
      const or = [];
      if (updates.username) or.push({ username: updates.username });
      if (updates.email) or.push({ email: updates.email });
      const conflict = await User.findOne({ _id: { $ne: req.user._id }, $or: or });
      if (conflict) {
        const field = conflict.username === updates.username ? 'username' : 'email';
        return res.status(409).json({ success: false, message: `That ${field} is already in use.` });
      }
    }

    const updatedUser = await User.findByIdAndUpdate(
      req.user._id,
      { $set: updates },
      { new: true, runValidators: true }
    ).select('-passwordHash');

    await logActivity({
      action: 'PROFILE_UPDATED',
      actorId: req.user._id,
      actorRole: req.user.role,
      description: `Updated profile details for ${updatedUser.username}.`,
      relatedRecordId: req.user._id,
      relatedModel: 'User'
    });

    return res.json({
      success: true,
      message: 'Profile updated successfully.',
      user: updatedUser.toJSON()
    });
  } catch (err) {
    next(err);
  }
}

async function listNotifications(req, res, next) {
  try {
    const notifications = await Notification.find({ userId: req.user._id })
      .sort({ createdAt: -1 })
      .limit(40);
    const unreadCount = await Notification.countDocuments({ userId: req.user._id, isRead: false });
    return res.json({ success: true, notifications, unreadCount });
  } catch (err) {
    next(err);
  }
}

async function markNotificationRead(req, res, next) {
  try {
    const n = await Notification.findOneAndUpdate(
      { _id: req.params.id, userId: req.user._id },
      { $set: { isRead: true } },
      { new: true }
    );
    if (!n) {
      return res.status(404).json({ success: false, message: 'Notification not found.' });
    }
    return res.json({ success: true, notification: n });
  } catch (err) {
    next(err);
  }
}

async function markAllNotificationsRead(req, res, next) {
  try {
    await Notification.updateMany({ userId: req.user._id, isRead: false }, { $set: { isRead: true } });
    return res.json({ success: true, message: 'All notifications marked as read.' });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getProfile,
  updateProfile,
  listNotifications,
  markNotificationRead,
  markAllNotificationsRead
};
