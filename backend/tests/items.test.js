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
let agentA, csrfA, agentB, csrfB, adminAgent, adminCsrf;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await connectDB(mongod.getUri());
  app = createApp();

  agentA = request.agent(app);
  csrfA = (await agentA.post('/api/auth/register').send({
    name: 'Student A', username: 'stu_a', email: 'stua@campus.edu', password: 'Password123', confirmPassword: 'Password123'
  })).body.csrfToken;

  agentB = request.agent(app);
  csrfB = (await agentB.post('/api/auth/register').send({
    name: 'Student B', username: 'stu_b', email: 'stub@campus.edu', password: 'Password123', confirmPassword: 'Password123'
  })).body.csrfToken;

  await User.create({
    name: 'Admin User', username: 'adm_i', email: 'admi@campus.edu',
    passwordHash: await bcrypt.hash('AdminPass@2026', 10), role: 'admin'
  });
  adminAgent = request.agent(app);
  adminCsrf = (await adminAgent.post('/api/auth/admin/login').send({
    identifier: 'adm_i', password: 'AdminPass@2026'
  })).body.csrfToken;
});

afterAll(async () => {
  await disconnectDB();
  if (mongod) await mongod.stop();
});

describe('Stage (b): Items CRUD, Validation, Private Detail & Upload Security', () => {
  let lostId;
  const today = new Date().toISOString().slice(0, 10);

  test('Rejects invalid inputs: future date, invalid category, invalid ObjectId', async () => {
    const future = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
    expect((await agentA.post('/api/items/lost').set('X-CSRF-Token', csrfA).send({
      itemName: 'Wallet', category: 'Wallet / Purse', location: 'Library', dateLost: future
    })).status).toBe(400);

    expect((await agentA.post('/api/items/lost').set('X-CSRF-Token', csrfA).send({
      itemName: 'Wallet', category: 'FakeCategory', location: 'Library', dateLost: today
    })).status).toBe(400);

    expect((await agentA.get('/api/items/lost/bad-object-id')).status).toBe(400);
  });

  test('Creates lost item with blank colour (missing field) & privateDetail', async () => {
    const res = await agentA.post('/api/items/lost').set('X-CSRF-Token', csrfA).send({
      itemName: 'Denim Jacket',
      category: 'Clothing',
      colour: '',
      location: 'Main Gate',
      dateLost: today,
      description: 'Medium jacket',
      privateDetail: 'SECRET_STITCHING_992'
    });
    expect(res.status).toBe(201);
    expect(res.body.item.privateDetail).toBe('SECRET_STITCHING_992');
    lostId = res.body.item._id;
  });

  test('Rejects spoofed non-image upload via magic-byte validation', async () => {
    const fakePng = Buffer.from('NOT_A_REAL_PNG_FILE');
    const res = await agentA.post('/api/items/lost').set('X-CSRF-Token', csrfA)
      .field('itemName', 'Bad Upload Item')
      .field('category', 'Other')
      .field('location', 'Library')
      .field('dateLost', today)
      .attach('image', fakePng, { filename: 'bad.png', contentType: 'image/png' });
    expect(res.status).toBe(400);
  });

  test('Student B cannot view, edit, or delete Student A report', async () => {
    expect((await agentB.get(`/api/items/lost/${lostId}`)).status).toBe(403);
    expect((await agentB.put(`/api/items/lost/${lostId}`).set('X-CSRF-Token', csrfB).send({ location: 'Cafeteria' })).status).toBe(403);
    expect((await agentB.delete(`/api/items/lost/${lostId}`).set('X-CSRF-Token', csrfB)).status).toBe(403);
  });

  test('Owner and admin can read/update/delete cleanly', async () => {
    const upd = await agentA.put(`/api/items/lost/${lostId}`).set('X-CSRF-Token', csrfA).send({ location: 'Central Library' });
    expect(upd.status).toBe(200);
    expect(upd.body.item.location).toBe('Central Library');

    const admList = await adminAgent.get('/api/admin/reports?type=lost');
    expect(admList.status).toBe(200);
    expect(admList.body.reports[0].privateDetail).toBe('SECRET_STITCHING_992');

    const del = await agentA.delete(`/api/items/lost/${lostId}`).set('X-CSRF-Token', csrfA);
    expect(del.status).toBe(200);
    expect((await agentA.get(`/api/items/lost/${lostId}`)).status).toBe(404);
  });
});
