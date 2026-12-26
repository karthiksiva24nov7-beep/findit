const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const bcrypt = require('bcryptjs');
const { connectDB, disconnectDB } = require('../config/db');
const User = require('../models/User');
const { logActivity } = require('./activityLogger');

async function createAdmin() {
  const name = (process.env.ADMIN_NAME || 'FindIt Administrator').trim();
  const username = (process.env.ADMIN_USERNAME || 'admin').trim().toLowerCase();
  const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD || '';

  if (!email || !password) {
    console.error('[SETUP-ADMIN] Missing ADMIN_EMAIL or ADMIN_PASSWORD in backend/.env.');
    console.error('[SETUP-ADMIN] Configure them first, then run: npm run setup-admin');
    process.exit(1);
  }

  if (password.includes('replace_with') || password.length < 10) {
    console.error('[SETUP-ADMIN] ADMIN_PASSWORD must be a strong password (at least 10 characters) and not the example placeholder.');
    process.exit(1);
  }

  try {
    await connectDB();

    const existing = await User.findOne({ $or: [{ username }, { email }] });
    if (existing) {
      console.log(`[SETUP-ADMIN] Account already exists for "${existing.username}" (${existing.email}) with role "${existing.role}". No changes made.`);
      return;
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const admin = await User.create({
      name,
      username,
      email,
      passwordHash,
      role: 'admin'
    });

    await logActivity({
      action: 'ADMIN_PROVISIONED',
      actorId: admin._id,
      actorRole: 'system',
      description: `Administrator account "${admin.username}" provisioned via setup script.`,
      relatedRecordId: admin._id,
      relatedModel: 'User'
    });

    console.log('==================================================');
    console.log('  Administrator Account Created Successfully      ');
    console.log('==================================================');
    console.log(`  Username : ${admin.username}`);
    console.log(`  Email    : ${admin.email}`);
    console.log(`  Role     : ${admin.role}`);
    console.log('  Password : (stored as bcrypt hash in MongoDB)   ');
    console.log('==================================================');
  } catch (err) {
    console.error('[SETUP-ADMIN ERROR]', err.message);
    process.exitCode = 1;
  } finally {
    await disconnectDB();
  }
}

createAdmin();
