const Activity = require('../models/Activity');

/**
 * Persists an audit or AI agent activity event to MongoDB.
 * Failures are logged without crashing the main request flow.
 */
async function logActivity({
  action,
  actorId = null,
  actorRole = 'system',
  description,
  relatedRecordId = null,
  relatedModel = null,
  metadata = null
}) {
  try {
    return await Activity.create({
      action,
      actorId,
      actorRole,
      description: String(description || '').slice(0, 500),
      relatedRecordId,
      relatedModel,
      metadata,
      timestamp: new Date()
    });
  } catch (err) {
    console.error('[ACTIVITY_LOG_ERROR]', err.message);
    return null;
  }
}

module.exports = { logActivity };
