/**
 * backend/middleware/authMiddleware.js
 * Session-based authentication (express-session stored in MongoDB via connect-mongo)
 * plus double-submit CSRF protection and server-side HTML page role guards.
 */

'use strict';

const crypto = require('crypto');
const User = require('../models/User');

const SESSION_COOKIE_NAME = 'findit.sid';
const CSRF_COOKIE_NAME = 'findit_csrf';

function generateCsrfToken() {
  return crypto.randomBytes(32).toString('hex');
}

function getCsrfCookieOptions() {
  return {
    httpOnly: false,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 24 * 60 * 60 * 1000
  };
}

/**
 * Saves the authenticated user ID & role into the MongoDB-backed session
 * and regenerates session ID to prevent session fixation attacks.
 */
function establishSession(req, res, user) {
  return new Promise((resolve, reject) => {
    req.session.regenerate((err) => {
      if (err) return reject(err);
      const csrfToken = generateCsrfToken();
      req.session.userId = user._id.toString();
      req.session.role = user.role;
      req.session.csrfToken = csrfToken;
      req.session.save((saveErr) => {
        if (saveErr) return reject(saveErr);
        res.cookie(CSRF_COOKIE_NAME, csrfToken, getCsrfCookieOptions());
        resolve({ csrfToken });
      });
    });
  });
}

function destroySession(req, res) {
  return new Promise((resolve) => {
    const isProd = process.env.NODE_ENV === 'production';
    const clearCookies = () => {
      res.clearCookie(SESSION_COOKIE_NAME, { path: '/', sameSite: 'lax', secure: isProd });
      res.clearCookie(CSRF_COOKIE_NAME, { path: '/', sameSite: 'lax', secure: isProd });
      resolve();
    };
    if (!req.session) return clearCookies();
    req.session.destroy(() => clearCookies());
  });
}

/**
 * Loads the authoritative User document from MongoDB for every protected API request.
 * Never trusts role information sent from the browser.
 */
async function protect(req, res, next) {
  try {
    const userId = req.session && req.session.userId;
    if (!userId) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required. Please log in to continue.'
      });
    }

    const user = await User.findById(userId).select('-passwordHash');
    if (!user) {
      await destroySession(req, res);
      return res.status(401).json({
        success: false,
        message: 'Your account no longer exists. Please log in again.'
      });
    }

    // Keep role in sync with authoritative DB record
    req.user = user;
    req.session.role = user.role;
    next();
  } catch (err) {
    next(err);
  }
}

/**
 * Server-side guard for protected HTML pages (e.g. /dashboard, /admin, /kb).
 * Checks the user's role on the server BEFORE sending any dashboard HTML!
 */
function requirePageAuth(requiredRole = null) {
  return async (req, res, next) => {
    try {
      const loginRedirect = requiredRole === 'admin' ? '/admin/login' : '/login';
      const userId = req.session && req.session.userId;
      if (!userId) {
        return res.redirect(loginRedirect);
      }
      const user = await User.findById(userId).select('-passwordHash');
      if (!user) {
        await destroySession(req, res);
        return res.redirect(loginRedirect);
      }
      if (requiredRole && user.role !== requiredRole) {
        return res.redirect(user.role === 'admin' ? '/admin' : '/dashboard');
      }
      req.user = user;
      next();
    } catch (err) {
      next(err);
    }
  };
}

/**
 * Double-submit CSRF protection for session-authenticated state-changing requests.
 */
function verifyCsrf(req, res, next) {
  const safeMethods = new Set(['GET', 'HEAD', 'OPTIONS']);
  if (safeMethods.has(req.method)) return next();

  const isAuthenticated = Boolean(req.session && req.session.userId);
  if (!isAuthenticated) return next();

  const expected = req.session.csrfToken || (req.cookies && req.cookies[CSRF_COOKIE_NAME]);
  const provided = req.get('X-CSRF-Token');

  if (!expected || !provided) {
    return res.status(403).json({
      success: false,
      message: 'CSRF token missing. Please refresh the page and try again.'
    });
  }

  const expBuf = Buffer.from(String(expected));
  const provBuf = Buffer.from(String(provided));
  if (expBuf.length !== provBuf.length || !crypto.timingSafeEqual(expBuf, provBuf)) {
    return res.status(403).json({
      success: false,
      message: 'Invalid CSRF token. Please refresh the page and try again.'
    });
  }

  next();
}

module.exports = {
  SESSION_COOKIE_NAME,
  CSRF_COOKIE_NAME,
  generateCsrfToken,
  getCsrfCookieOptions,
  establishSession,
  destroySession,
  protect,
  requirePageAuth,
  verifyCsrf
};
