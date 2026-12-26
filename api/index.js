/**
 * api/index.js
 * Vercel Serverless Function entry point for FindIt AI.
 *
 * Uses raw Node HTTP response methods in the catch handler (res.statusCode / res.end)
 * so startup errors NEVER trigger a secondary "res.status is not a function" crash
 * and always return a clear, non-secret JSON diagnostic.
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

function sendJson(res, statusCode, payload) {
  if (res.headersSent) {
    res.end();
    return;
  }
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload, null, 2));
}

module.exports = async (req, res) => {
  try {
    const app = await getInitializedApp();
    return app(req, res);
  } catch (err) {
    console.error('[VERCEL_INIT_ERROR]', err && err.stack ? err.stack : err);
    return sendJson(res, 500, {
      success: false,
      errorType: (err && err.name) || 'StartupError',
      message: (err && err.message) || 'Server initialization failed.',
      hint: 'Verify MONGODB_URI and SESSION_SECRET in Vercel Project Settings -> Environment Variables, and confirm MongoDB Atlas Network Access allows 0.0.0.0/0.'
    });
  }
};
