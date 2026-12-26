const mongoose = require('mongoose');

/**
 * Validates required environment variables before booting the server.
 * Never prints secret values to logs.
 */
function validateEnv() {
  const missing = [];
  if (!process.env.MONGODB_URI || !process.env.MONGODB_URI.trim()) {
    missing.push('MONGODB_URI');
  }
  const secret = (process.env.SESSION_SECRET || process.env.JWT_SECRET || '').trim();
  if (!secret) {
    missing.push('SESSION_SECRET');
  }

  if (missing.length > 0) {
    throw new Error(
      `Missing required environment variable(s): ${missing.join(', ')}. ` +
      `Copy backend/.env.example to backend/.env and configure all required values.`
    );
  }

  if (secret.length < 24) {
    throw new Error(
      'SESSION_SECRET must be at least 24 characters long (recommended: 64+ random hex chars).'
    );
  }

  if (process.env.NODE_ENV === 'production' && secret.includes('replace_with')) {
    throw new Error('Production SESSION_SECRET cannot use the example placeholder value.');
  }
}

async function connectDB(uriOverride) {
  const uri = uriOverride || process.env.MONGODB_URI;
  if (!uri || !uri.trim()) {
    throw new Error(
      'MONGODB_URI is not configured. Set it in backend/.env to a local MongoDB instance or MongoDB Atlas URI.'
    );
  }

  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

  mongoose.set('strictQuery', true);

  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 8000,
    autoIndex: true
  });

  const conn = mongoose.connection;
  console.log(`[DB] Connected to MongoDB host: ${conn.host} | database: ${conn.name}`);
  return conn;
}

async function disconnectDB() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}

module.exports = { validateEnv, connectDB, disconnectDB };
