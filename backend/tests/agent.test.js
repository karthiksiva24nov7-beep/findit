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
const { ensureModelState } = require('../services/modelService');
const { SYNTHETIC_TEST_SET } = require('../../ai/syntheticData');

let mongod;
let app;
let lostAgent, lostCsrf, foundAgent, foundCsrf, adminAgent, adminCsrf;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await connectDB(mongod.getUri());
  await ensureModelState();
  app = createApp();

  lostAgent = request.agent(app);
  lostCsrf = (await lostAgent.post('/api/auth/register').send({
    name: 'Aarav', username: 'aarav_f', email: 'aaravf@campus.edu', password: 'Password123', confirmPassword: 'Password123'
  })).body.csrfToken;

  foundAgent = request.agent(app);
  foundCsrf = (await foundAgent.post('/api/auth/register').send({
    name: 'Priya', username: 'priya_f', email: 'priyaf@campus.edu', password: 'Password123', confirmPassword: 'Password123'
  })).body.csrfToken;

  await User.create({
    name: 'Admin Flow', username: 'adm_flow', email: 'admflow@campus.edu',
    passwordHash: await bcrypt.hash('AdminPass@2026', 10), role: 'admin'
  });
  adminAgent = request.agent(app);
  adminCsrf = (await adminAgent.post('/api/auth/admin/login').send({
    identifier: 'adm_flow', password: 'AdminPass@2026'
  })).body.csrfToken;
});

afterAll(async () => {
  await disconnectDB();
  if (mongod) await mongod.stop();
});

describe('Full End-to-End Lost -> Match -> Claim -> Verify -> NB Learning -> Handover Flow', () => {
  const today = new Date().toISOString().slice(0, 10);
  let matchId, claimId;

  test('Public AI endpoints return PEAS, Knowledge Base, and UCS vs A* comparison', async () => {
    const info = await request(app).get('/api/agent/info');
    expect(info.status).toBe(200);
    expect(info.body.agent.goal).toBeTruthy();

    const kbRes = await request(app).get('/api/agent/kb');
    expect(kbRes.status).toBe(200);
    expect(kbRes.body.knowledgeBase.itemFrames['Wallet / Purse']).toBeTruthy();
    expect(kbRes.body.rules.length).toBeGreaterThanOrEqual(15);

    const routeRes = await request(app).get('/api/agent/route?from=MAIN_GATE&to=COLLECTION_DESK');
    expect(routeRes.status).toBe(200);
    expect(routeRes.body.comparison.sameOptimalCost).toBe(true);
    expect(routeRes.body.comparison.astar.nodesExpanded).toBeLessThanOrEqual(routeRes.body.comparison.ucs.nodesExpanded);

    const badRoute = await request(app).get('/api/agent/route?from=FAKE_NODE');
    expect(badRoute.status).toBe(400);
  });

  test('Complete lost-to-handover flow preserves privateDetail secrecy and updates Naive Bayes counts', async () => {
    // 1. Aarav reports lost Black Wallet with privateDetail
    const lostRes = await lostAgent.post('/api/items/lost').set('X-CSRF-Token', lostCsrf).send({
      itemName: 'Black Wallet',
      category: 'Wallet / Purse',
      colour: 'Black',
      location: 'Central Library',
      dateLost: today,
      description: 'Bi-fold wallet',
      privateDetail: 'SECRET_METRO_CARD_4821'
    });
    expect(lostRes.status).toBe(201);

    // 2. Priya reports found Leather Billfold (synonym!) in Reading Room (same building!)
    const foundRes = await foundAgent.post('/api/items/found').set('X-CSRF-Token', foundCsrf).send({
      itemName: 'Leather Billfold',
      category: 'Wallet / Purse',
      colour: 'Matte Black',
      location: 'Reading Room',
      dateFound: today,
      description: 'Found near desk',
      privateDetail: 'FOUND_SIDE_SECRET_77'
    });
    expect(foundRes.status).toBe(201);
    expect(foundRes.body.agentSummary.newMatches).toBe(1);

    // 3. Aarav views suggested matches — gets full "Why this match?", but NOT Priya's privateDetail!
    const aaravMatches = await lostAgent.get('/api/agent/matches');
    expect(aaravMatches.status).toBe(200);
    expect(aaravMatches.body.matches.length).toBe(1);
    const m = aaravMatches.body.matches[0];
    matchId = m._id;
    expect(m.firedRules.length).toBeGreaterThanOrEqual(5);
    expect(m.naiveBayesProbability).toBeGreaterThan(70);
    expect(m.routeComparison.astar.found).toBe(true);
    expect(m.plan.timeline.length).toBe(5);
    expect(m.lostItemId.privateDetail).toBe('SECRET_METRO_CARD_4821'); // own detail visible
    expect(m.foundItemId.privateDetail).toBeUndefined();               // other student's privateDetail HIDDEN!

    // Priya also cannot see Aarav's privateDetail!
    const priyaMatches = await foundAgent.get('/api/agent/matches');
    expect(priyaMatches.body.matches[0].lostItemId.privateDetail).toBeUndefined();
    expect(priyaMatches.body.matches[0].foundItemId.privateDetail).toBe('FOUND_SIDE_SECRET_77');

    // 4. Aarav submits a Claim
    const claimRes = await lostAgent.post(`/api/agent/matches/${matchId}/claim`).set('X-CSRF-Token', lostCsrf).send({
      message: 'This is my wallet from 2nd floor study desk.',
      verificationProof: 'Metro card ending 4821'
    });
    expect(claimRes.status).toBe(201);
    claimId = claimRes.body.claim._id;

    // 5. Admin inspects claim (sees both privateDetails for comparison) & approves it
    const admClaims = await adminAgent.get('/api/agent/claims');
    expect(admClaims.status).toBe(200);
    expect(admClaims.body.claims[0].lostItemId.privateDetail).toBe('SECRET_METRO_CARD_4821');
    expect(admClaims.body.claims[0].foundItemId.privateDetail).toBe('FOUND_SIDE_SECRET_77');

    const reviewRes = await adminAgent.post(`/api/agent/claims/${claimId}/review`)
      .set('X-CSRF-Token', adminCsrf)
      .send({ decision: 'approved', notes: 'Metro card matches.' });
    expect(reviewRes.status).toBe(200);

    // 6. Admin cannot record handover BEFORE confirming the match (planner precondition!)
    const earlyHandover = await adminAgent.post(`/api/agent/matches/${matchId}/handover`)
      .set('X-CSRF-Token', adminCsrf)
      .send({ recipientName: 'Aarav' });
    expect(earlyHandover.status).toBe(400);

    // 7. Admin confirms the match -> Naive Bayes counts update!
    const modelBefore = await adminAgent.get('/api/agent/model');
    expect(modelBefore.body.model.adminUpdates).toBe(0);

    const confirmRes = await adminAgent.post(`/api/agent/matches/${matchId}/verify`)
      .set('X-CSRF-Token', adminCsrf)
      .send({ decision: 'confirmed', notes: 'Ownership verified via metro card.' });
    expect(confirmRes.status).toBe(200);
    expect(confirmRes.body.learning.adminUpdates).toBe(1);
    expect(confirmRes.body.learning.afterMetrics.total).toBe(SYNTHETIC_TEST_SET.length);

    // 7b. Admin-only safe reset to baseline (unauth -> 401, student -> 403, missing CSRF -> 403, admin -> 200)
    expect((await request(app).post('/api/agent/model/reset')).status).toBe(401);
    expect((await lostAgent.post('/api/agent/model/reset').set('X-CSRF-Token', lostCsrf)).status).toBe(403);
    expect((await adminAgent.post('/api/agent/model/reset')).status).toBe(403);

    const resetRes = await adminAgent.post('/api/agent/model/reset').set('X-CSRF-Token', adminCsrf).send({});
    expect(resetRes.status).toBe(200);
    expect(resetRes.body.model.adminUpdates).toBe(0);
    expect(resetRes.body.model.recentFeedback.length).toBe(0);
    expect(resetRes.body.model.currentMetrics.accuracy).toBe(resetRes.body.model.baselineMetrics.accuracy);

    // 8. Admin checks CSP backtracking endpoint
    const cspRes = await adminAgent.get('/api/agent/csp');
    expect(cspRes.status).toBe(200);
    expect(cspRes.body.csp.constraintSatisfied).toBe(true);
    expect(cspRes.body.csp.assignedCount).toBe(1);

    // 9. Admin records handover -> all 5 planner steps complete!
    const handoverRes = await adminAgent.post(`/api/agent/matches/${matchId}/handover`)
      .set('X-CSRF-Token', adminCsrf)
      .send({ recipientName: 'Aarav Sharma', deskLocation: 'Collection Desk (Student Center)' });
    expect(handoverRes.status).toBe(200);
    expect(handoverRes.body.match.verificationStatus).toBe('handed_over');
    expect(handoverRes.body.match.plan.remainingSteps.length).toBe(0);

    // 10. Aarav received real in-app notifications (match, claim approved, confirmed, handover)
    const notifRes = await lostAgent.get('/api/users/notifications');
    expect(notifRes.status).toBe(200);
    expect(notifRes.body.notifications.length).toBeGreaterThanOrEqual(4);
    expect(notifRes.body.unreadCount).toBeGreaterThanOrEqual(4);
  });
});
