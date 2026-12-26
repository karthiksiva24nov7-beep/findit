/**
 * backend/app.js
 * Express application factory with:
 * - MongoDB-backed session authentication (express-session + connect-mongo)
 * - Strict offline-first Helmet CSP (NO external CDN assets!)
 * - Separate server-guarded routes for /login, /admin/login, /dashboard, /admin, /kb
 */

'use strict';

const path = require('path');
const express = require('express');
const mongoose = require('mongoose');
const session = require('express-session');
const connectMongo = require('connect-mongo');
const MongoStore = connectMongo.MongoStore || connectMongo.default || connectMongo;
const helmet = require('helmet');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const rateLimit = require('express-rate-limit');

const authRoutes = require('./routes/authRoutes');
const userRoutes = require('./routes/userRoutes');
const itemRoutes = require('./routes/itemRoutes');
const agentRoutes = require('./routes/agentRoutes');
const adminRoutes = require('./routes/adminRoutes');
const { SESSION_COOKIE_NAME, requirePageAuth } = require('./middleware/authMiddleware');
const { notFoundHandler, errorHandler } = require('./middleware/errorMiddleware');
const { ITEM_CATEGORIES } = require('../ai/knowledgeBase');
const { DEFAULT_GOAL_NODE } = require('../ai/campusGraph');

function createApp(options = {}) {
  const app = express();
  const frontendDir = path.join(__dirname, '..', 'frontend');

  // Trust reverse proxy (required on Vercel for secure HTTPS session cookies)
  app.set('trust proxy', 1);

  const allowedOrigins = (process.env.FRONTEND_ORIGIN || 'http://localhost:5000')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  if (process.env.VERCEL_URL) {
    allowedOrigins.push(`https://${process.env.VERCEL_URL}`);
  }
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    allowedOrigins.push(`https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`);
  }

  // Strict offline-ready Content Security Policy (zero external CDNs!)
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          fontSrc: ["'self'", 'data:'],
          imgSrc: ["'self'", 'data:', 'blob:'],
          connectSrc: ["'self'"],
          objectSrc: ["'none'"],
          frameAncestors: ["'none'"],
          baseUri: ["'self'"]
        }
      },
      crossOriginEmbedderPolicy: false
    })
  );

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
        return callback(new Error(`CORS blocked for origin: ${origin}`));
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'X-CSRF-Token']
    })
  );

  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));
  app.use(cookieParser());

  // MongoDB-backed session middleware
  const sessionSecret =
    process.env.SESSION_SECRET ||
    process.env.JWT_SECRET ||
    'dev_only_fallback_secret_change_in_env';

  const sessionStore =
    options.sessionStore ||
    MongoStore.create({
      client: mongoose.connection.getClient(),
      collectionName: 'sessions',
      ttl: 24 * 60 * 60 // 1 day
    });

  app.use(
    session({
      name: SESSION_COOKIE_NAME,
      secret: sessionSecret,
      store: sessionStore,
      resave: false,
      saveUninitialized: false,
      rolling: true,
      cookie: {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
        maxAge: 24 * 60 * 60 * 1000
      }
    })
  );

  // Global API rate limit
  const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: process.env.NODE_ENV === 'test' ? 3000 : 500,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, message: 'Too many requests. Please try again shortly.' }
  });
  app.use('/api', apiLimiter);

  // Health endpoint
  app.get('/api/health', (_req, res) => {
    const dbStates = ['disconnected', 'connected', 'connecting', 'disconnecting'];
    const readyState = mongoose.connection.readyState;
    res.status(readyState === 1 ? 200 : 503).json({
      success: readyState === 1,
      status: readyState === 1 ? 'ok' : 'degraded',
      database: dbStates[readyState] || 'unknown',
      authMode: 'express-session (MongoDB store)',
      categories: ITEM_CATEGORIES,
      collectionDeskNode: DEFAULT_GOAL_NODE
    });
  });

  // Mount API routes
  app.use('/api/auth', authRoutes);
  app.use('/api/users', userRoutes);
  app.use('/api/items', itemRoutes);
  app.use('/api/agent', agentRoutes);
  app.use('/api/admin', adminRoutes);

  // Public page routes (separate Student & Admin login pages + public KB page)
  app.get('/', (_req, res) => res.sendFile(path.join(frontendDir, 'index.html')));
  app.get('/login', (_req, res) => res.sendFile(path.join(frontendDir, 'login.html')));
  app.get('/login.html', (_req, res) => res.redirect('/login'));
  app.get('/admin/login', (_req, res) => res.sendFile(path.join(frontendDir, 'admin-login.html')));
  app.get('/register', (_req, res) => res.sendFile(path.join(frontendDir, 'register.html')));
  app.get('/register.html', (_req, res) => res.redirect('/register'));
  app.get('/kb', (_req, res) => res.sendFile(path.join(frontendDir, 'kb.html')));

  // SERVER-PROTECTED HTML pages (direct access without role redirects on server!)
  app.get('/dashboard', requirePageAuth('user'), (_req, res) =>
    res.sendFile(path.join(frontendDir, 'user.html'))
  );
  app.get('/user.html', requirePageAuth('user'), (_req, res) =>
    res.sendFile(path.join(frontendDir, 'user.html'))
  );
  app.get('/admin', requirePageAuth('admin'), (_req, res) =>
    res.sendFile(path.join(frontendDir, 'admin.html'))
  );
  app.get('/admin.html', requirePageAuth('admin'), (_req, res) =>
    res.sendFile(path.join(frontendDir, 'admin.html'))
  );

  // Static assets (CSS, JS, images only — HTML routes handled above with server auth!)
  app.use('/css', express.static(path.join(frontendDir, 'css')));
  app.use('/js', express.static(path.join(frontendDir, 'js')));
  app.use('/assets', express.static(path.join(frontendDir, 'assets')));
  app.get('/index.html', (_req, res) => res.sendFile(path.join(frontendDir, 'index.html')));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

module.exports = { createApp };
