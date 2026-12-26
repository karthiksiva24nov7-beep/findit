/**
 * backend/controllers/authController.js
 * Handles student registration, SEPARATE student and admin session login,
 * logout, current session lookup, and CSRF token issuance.
 */

'use strict';

const bcrypt = require('bcryptjs');
const User = require('../models/User');
const {
  CSRF_COOKIE_NAME,
  generateCsrfToken,
  getCsrfCookieOptions,
  establishSession,
  destroySession
} = require('../middleware/authMiddleware');
const { logActivity } = require('../utils/activityLogger');

const SALT_ROUNDS = 12;

function getCsrfToken(req, res) {
  let token = (req.session && req.session.csrfToken) || (req.cookies && req.cookies[CSRF_COOKIE_NAME]);
  if (!token) {
    token = generateCsrfToken();
    if (req.session) req.session.csrfToken = token;
    res.cookie(CSRF_COOKIE_NAME, token, getCsrfCookieOptions());
  }
  return res.json({ success: true, csrfToken: token });
}

async function register(req, res, next) {
  try {
    const name = String(req.body.name || '').trim();
    const username = String(req.body.username || '').trim().toLowerCase();
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');

    const existing = await User.findOne({ $or: [{ username }, { email }] });
    if (existing) {
      const conflict = existing.username === username ? 'username' : 'email';
      return res.status(409).json({
        success: false,
        message: `An account with that ${conflict} already exists.`
      });
    }

    const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);

    // Public registration ALWAYS creates a student account (never admin!)
    const user = await User.create({
      name,
      username,
      email,
      passwordHash,
      role: 'user'
    });

    const { csrfToken } = await establishSession(req, res, user);

    await logActivity({
      action: 'USER_REGISTERED',
      actorId: user._id,
      actorRole: 'user',
      description: `Student registered: ${user.username}`,
      relatedRecordId: user._id,
      relatedModel: 'User'
    });

    return res.status(201).json({
      success: true,
      message: 'Student account created successfully.',
      csrfToken,
      redirect: '/dashboard',
      user: user.toJSON()
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Shared login helper with role check so /login is strictly for students
 * and /admin/login is strictly for administrators.
 */
function buildLoginHandler(requiredPortalRole) {
  return async (req, res, next) => {
    try {
      const identifier = String(
        req.body.identifier || req.body.username || req.body.email || ''
      )
        .trim()
        .toLowerCase();
      const password = String(req.body.password || '');

      if (!identifier || !password) {
        return res.status(400).json({
          success: false,
          message: 'Please enter both your username/email and password.'
        });
      }

      const user = await User.findOne({
        $or: [{ username: identifier }, { email: identifier }]
      }).select('+passwordHash');

      if (!user) {
        return res.status(401).json({
          success: false,
          message: 'Invalid username/email or password.'
        });
      }

      const validPassword = await bcrypt.compare(password, user.passwordHash);
      if (!validPassword) {
        return res.status(401).json({
          success: false,
          message: 'Invalid username/email or password.'
        });
      }

      // Enforce separate student vs admin login portals!
      if (requiredPortalRole === 'admin' && user.role !== 'admin') {
        return res.status(403).json({
          success: false,
          message: 'This page is for administrators only. Please use the Student Login page (/login).'
        });
      }
      if (requiredPortalRole === 'user' && user.role === 'admin') {
        return res.status(403).json({
          success: false,
          message: 'Administrator accounts must sign in through the Admin Login page (/admin/login).'
        });
      }

      const { csrfToken } = await establishSession(req, res, user);

      await logActivity({
        action: user.role === 'admin' ? 'ADMIN_LOGIN' : 'USER_LOGIN',
        actorId: user._id,
        actorRole: user.role,
        description: `${user.role === 'admin' ? 'Admin' : 'Student'} logged in: ${user.username}`,
        relatedRecordId: user._id,
        relatedModel: 'User'
      });

      return res.json({
        success: true,
        message: 'Login successful.',
        csrfToken,
        redirect: user.role === 'admin' ? '/admin' : '/dashboard',
        user: user.toJSON()
      });
    } catch (err) {
      next(err);
    }
  };
}

async function logout(req, res, next) {
  try {
    if (req.user) {
      await logActivity({
        action: 'USER_LOGOUT',
        actorId: req.user._id,
        actorRole: req.user.role,
        description: `${req.user.username} logged out.`,
        relatedRecordId: req.user._id,
        relatedModel: 'User'
      });
    }
    await destroySession(req, res);
    return res.json({
      success: true,
      message: 'Logged out successfully.'
    });
  } catch (err) {
    next(err);
  }
}

async function me(req, res) {
  let csrfToken = req.session.csrfToken || (req.cookies && req.cookies[CSRF_COOKIE_NAME]);
  if (!csrfToken) {
    csrfToken = generateCsrfToken();
    req.session.csrfToken = csrfToken;
    res.cookie(CSRF_COOKIE_NAME, csrfToken, getCsrfCookieOptions());
  }
  return res.json({
    success: true,
    csrfToken,
    user: req.user.toJSON()
  });
}

module.exports = {
  getCsrfToken,
  register,
  login: buildLoginHandler('user'),
  adminLogin: buildLoginHandler('admin'),
  logout,
  me
};
