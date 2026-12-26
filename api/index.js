/**
 * api/index.js
 * Vercel Serverless Function entry point for FindIt AI.
 *
 * Reuses the MongoDB Atlas connection and Express app across warm invocations
 * so serverless scaling does not create duplicate connections on every request.
 * All routes (including /dashboard and /admin) pass through Express so
 * server-side session & role guards keep working identically on Vercel.
 */

'use strict';

const { validateEnv, connectDB } = require('../backend/config/db');
const { ensureModelState } = require('../backend/services/modelService');
const { createApp } = require('../backend/app');

let cachedApp = null;
let initPromise = null;

async function getInitializedApp() {
  if (cachedApp) return cachedApp;
  if (!initPromise) {
    initPromise = (async () => {
      validateEnv();
      await connectDB();
      await ensureModelState();
      cachedApp = createApp();
      return cachedApp;
    })().catch((err) => {
      // Clear failed promise so subsequent requests can retry cleanly
      initPromise = null;
      throw err;
    });
  }
  return initPromise;
}

module.exports = async (req, res) => {
  try {
    const app = await getInitializedApp();
    return app(req, res);
  } catch (err) {
    console.error('[VERCEL_INIT_ERROR]', err.message);
    return res.status(500).json({
      success: false,
      message:
        'Server initialization failed. Check MONGODB_URI and SESSION_SECRET in Vercel Environment Variables and confirm MongoDB Atlas Network Access allows 0.0.0.0/0.'
    });
  }
};
