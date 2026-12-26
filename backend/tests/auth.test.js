'use strict';

const { MongoMemoryServer } = require('mongodb-memory-server');
const request = require('supertest');
const bcrypt = require('bcryptjs');

process.env.NODE_ENV = 'test';
process.env.SESSION_SECRET = 'test_session_secret_key_minimum_32_characters_long';
process.env.FRONTEND_ORIGIN = 'http://localhost:5000';

const { connectDB, disconnectDB } = require('../config/db');
const { createApp } = require('../app');
const User = require('../models/User');

let mongod;
let app;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await connectDB(mongod.getUri());
  app = createApp();

  const adminHash = await bcrypt.hash('AdminPass@2026', 10);
  await User.create({
    name: 'Campus Admin',
    username: 'admin_demo',
    email: 'admin@campus.edu',
    passwordHash: adminHash,
    role: 'admin'
  });
});

afterAll(async () => {
  await disconnectDB();
  if (mongod) await mongod.stop();
});

describe('Stage (c): Session Auth, Separate Portals, CSRF & Server Role Checks', () => {
  test('Health check reports MongoDB connected and express-session mode', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.database).toBe('connected');
    expect(res.body.authMode).toContain('express-session');
  });

  test('Protected HTML pages redirect unauthenticated users on the server', async () => {
    const dash = await request(app).get('/dashboard');
    expect(dash.status).toBe(302);
    expect(dash.headers.location).toBe('/login');

    const adm = await request(app).get('/admin');
    expect(adm.status).toBe(302);
    expect(adm.headers.location).toBe('/admin/login');
  });

  test('Public APIs reject unauthenticated callers', async () => {
    expect((await request(app).get('/api/auth/me')).status).toBe(401);
    expect((await request(app).get('/api/items/lost')).status).toBe(401);
    expect((await request(app).get('/api/admin/dashboard')).status).toBe(401);
    expect((await request(app).get('/api/agent/csp')).status).toBe(401);
  });

  test('Student registration hashes password, creates session cookie, ignores role escalation', async () => {
    const agent = request.agent(app);
    const res = await agent.post('/api/auth/register').send({
      name: 'Alice Student',
      username: 'alice_s',
      email: 'alice@campus.edu',
      password: 'Password123',
      confirmPassword: 'Password123',
      role: 'admin'
    });

    expect(res.status).toBe(201);
    expect(res.body.user.role).toBe('user');
    expect(res.body.redirect).toBe('/dashboard');
    expect(res.body.user.passwordHash).toBeUndefined();

    const cookies = res.headers['set-cookie'] || [];
    const sid = cookies.find((c) => c.startsWith('findit.sid='));
    expect(sid).toBeTruthy();
    expect(sid.toLowerCase()).toContain('httponly');

    const stored = await User.findOne({ username: 'alice_s' }).select('+passwordHash');
    expect(stored.passwordHash).not.toBe('Password123');
    expect(await bcrypt.compare('Password123', stored.passwordHash)).toBe(true);
  });

  test('Prevents duplicate registration and rejects invalid registration input', async () => {
    const dup = await request(app).post('/api/auth/register').send({
      name: 'Alice Clone',
      username: 'alice_s',
      email: 'alice2@campus.edu',
      password: 'Password123',
      confirmPassword: 'Password123'
    });
    expect(dup.status).toBe(409);

    const weakPw = await request(app).post('/api/auth/register').send({
      name: 'Bob',
      username: 'bob_s',
      email: 'bob@campus.edu',
      password: 'weak',
      confirmPassword: 'weak'
    });
    expect(weakPw.status).toBe(400);
  });

  test('Separate login portals: student blocked from /admin/login and /admin; CSRF enforced', async () => {
    const student = request.agent(app);

    // Wrong portal rejected
    const wrongPortal = await student.post('/api/auth/admin/login').send({
      identifier: 'alice_s',
      password: 'Password123'
    });
    expect(wrongPortal.status).toBe(403);

    // Proper student login
    const ok = await student.post('/api/auth/login').send({
      identifier: 'alice@campus.edu',
      password: 'Password123'
    });
    expect(ok.status).toBe(200);
    const csrf = ok.body.csrfToken;

    // Server blocks student from /admin HTML page and admin APIs
    const admPage = await student.get('/admin');
    expect(admPage.status).toBe(302);
    expect(admPage.headers.location).toBe('/dashboard');
    expect((await student.get('/api/admin/dashboard')).status).toBe(403);
    expect((await student.get('/api/agent/csp')).status).toBe(403);

    // Mutation without CSRF rejected
    const noCsrf = await student.put('/api/users/profile').send({ name: 'Hacker' });
    expect(noCsrf.status).toBe(403);

    // Mutation with CSRF succeeds
    const upd = await student.put('/api/users/profile').set('X-CSRF-Token', csrf).send({ name: 'Alice Updated' });
    expect(upd.status).toBe(200);
    expect(upd.body.user.name).toBe('Alice Updated');

    // Logout destroys session
    const out = await student.post('/api/auth/logout').set('X-CSRF-Token', csrf);
    expect(out.status).toBe(200);
    expect((await student.get('/api/auth/me')).status).toBe(401);
  });

  test('Admin blocked from student /login portal, allowed on /admin/login and /admin', async () => {
    const adm = request.agent(app);

    const wrongPortal = await adm.post('/api/auth/login').send({
      identifier: 'admin_demo',
      password: 'AdminPass@2026'
    });
    expect(wrongPortal.status).toBe(403);

    const ok = await adm.post('/api/auth/admin/login').send({
      identifier: 'admin@campus.edu',
      password: 'AdminPass@2026'
    });
    expect(ok.status).toBe(200);
    expect(ok.body.redirect).toBe('/admin');

    const admDash = await adm.get('/api/admin/dashboard');
    expect(admDash.status).toBe(200);
    expect(admDash.body.stats.totalUsers).toBeGreaterThanOrEqual(2);
  });
});
