'use strict';

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });

const { validateEnv, connectDB, disconnectDB } = require('./config/db');
const { ensureModelState } = require('./services/modelService');
const { createApp } = require('./app');

const PORT = parseInt(process.env.PORT || '5000', 10) || 5000;

async function startServer() {
  try {
    validateEnv();
    await connectDB();
    await ensureModelState();

    const app = createApp();
    const server = app.listen(PORT, () => {
      console.log('=====================================================');
      console.log('  FindIt AI — Fundamentals of AI Lost & Found Agent  ');
      console.log('=====================================================');
      console.log(`  Landing Page   : http://localhost:${PORT}/`);
      console.log(`  Student Login  : http://localhost:${PORT}/login`);
      console.log(`  Admin Login    : http://localhost:${PORT}/admin/login`);
      console.log(`  Knowledge Base : http://localhost:${PORT}/kb`);
      console.log(`  API Base       : http://localhost:${PORT}/api`);
      console.log('=====================================================');
    });

    const shutdown = async (signal) => {
      console.log(`\n[SERVER] Received ${signal}. Closing cleanly...`);
      server.close(async () => {
        await disconnectDB();
        process.exit(0);
      });
    };
    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('SIGTERM', () => shutdown('SIGTERM'));
  } catch (err) {
    console.error('=====================================================');
    console.error('  [STARTUP FAILED] Could not start FindIt AI         ');
    console.error('=====================================================');
    console.error(`  Reason: ${err.message}`);
    console.error('  Check backend/.env and confirm MongoDB is running. ');
    console.error('=====================================================');
    process.exit(1);
  }
}

startServer();
