/**
 * api/index.js
 * Vercel Serverless Function entry point for FindIt AI.
 *
 * Defers backend module imports inside getInitializedApp() so any startup or
 * environment error returns a clear, non-secret JSON diagnostic instead of a
 * blank FUNCTION_INVOCATION_FAILED crash.
 */

'use strict';

let cachedApp = null;
let initPromise = null;

async function getInitializedApp() {
  if (cachedApp) return cachedApp;
  if (!initPromise) {
    initPromise = (async () => {
      const { validateEnv, connectDB } = require('../backend/config/db');
      const { ensureModelState } = require('../backend/services/modelService');
      const { createApp } = require('../backend/app');

      validateEnv();
      await connectDB();
      await ensureModelState();
      cachedApp = createApp();
      return cachedApp;
    })().catch((err) => {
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
    console.error('[VERCEL_INIT_ERROR]', err && err.stack ? err.stack : err);
    return res.status(500).json({
      success: false,
      errorType: (err && err.name) || 'StartupError',
      message: (err && err.message) || 'Server initialization failed.',
      hint: 'Verify MONGODB_URI and SESSION_SECRET in Vercel Project Settings -> Environment Variables, and confirm MongoDB Atlas Network Access allows 0.0.0.0/0.'
    });
  }
};
