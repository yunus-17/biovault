import mongoose from 'mongoose';
import { env } from './env.js';

const READY_STATE_LABELS = {
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting',
};

let lastConnectionError = null;
let lastErrorCategory = null;
let listenersRegistered = false;

/**
 * Extracts non-sensitive target metadata (host and database name) from the
 * configured MongoDB URI without exposing credentials.
 */
export function getDatabaseTargetInfo() {
  if (!env.mongodbUri) {
    return { host: null, database: null, protocol: null };
  }

  try {
    const parsed = new URL(env.mongodbUri);
    const dbName = parsed.pathname.replace(/^\/+/, '') || 'test (default)';
    return {
      protocol: parsed.protocol.replace(/:$/, ''),
      host: parsed.hostname || null,
      database: dbName,
    };
  } catch {
    return { host: null, database: null, protocol: null };
  }
}

/**
 * Classifies Mongoose / MongoDB driver connection errors into clear categories
 * so DNS, timeout, authentication, and IP access / TLS rejections are distinct.
 */
export function classifyDatabaseError(error) {
  const topMessage = error?.message || 'Unable to connect to MongoDB.';
  const code = error?.code ? String(error.code) : '';

  const serverMessages = [];
  if (error?.reason?.servers && typeof error.reason.servers.values === 'function') {
    for (const desc of error.reason.servers.values()) {
      const msg = desc?.error?.message || (typeof desc?.error === 'string' ? desc.error : '');
      if (msg) serverMessages.push(msg);
    }
  }

  const combined = [topMessage, ...serverMessages].join(' | ');
  const lower = combined.toLowerCase();

  if (
    code === 'ENOTFOUND' ||
    code === 'EAI_AGAIN' ||
    code === 'ESERVFAIL' ||
    lower.includes('querysrv') ||
    lower.includes('getaddrinfo')
  ) {
    return {
      category: 'DNS_ERROR',
      message: 'DNS resolution failed for MongoDB Atlas host.',
      hint: 'Verify MONGODB_URI hostname and internet/DNS connectivity.',
    };
  }

  if (
    code === '18' ||
    code === '8000' ||
    lower.includes('authentication failed') ||
    lower.includes('bad auth')
  ) {
    return {
      category: 'AUTH_ERROR',
      message: 'MongoDB authentication failed.',
      hint: 'Verify database username and password in server/.env.',
    };
  }

  if (
    lower.includes('tlsv1 alert internal error') ||
    lower.includes('ssl alert number 80') ||
    lower.includes('err_ssl_tlsv1_alert_internal_error') ||
    lower.includes('whitelist') ||
    lower.includes('ip address')
  ) {
    return {
      category: 'IP_ACCESS_OR_TLS_ERROR',
      message:
        'MongoDB Atlas rejected the TLS handshake (SSL alert 80). Your current IP address is likely not in the Atlas Network Access IP Access List.',
      hint: 'Add your current public IP (or 0.0.0.0/0 for dev) in MongoDB Atlas -> Security -> Network Access.',
    };
  }

  if (
    code === 'ETIMEDOUT' ||
    code === 'ESOCKETTIMEDOUT' ||
    lower.includes('timed out') ||
    lower.includes('timeout')
  ) {
    return {
      category: 'NETWORK_TIMEOUT',
      message: 'Connection to MongoDB Atlas timed out.',
      hint: 'Check firewall/proxy rules for outbound TCP port 27017.',
    };
  }

  if (
    code === 'ECONNREFUSED' ||
    code === 'ECONNRESET' ||
    code === 'EHOSTUNREACH' ||
    code === 'ENETUNREACH'
  ) {
    return {
      category: 'NETWORK_ERROR',
      message: `Network error (${code}) while reaching MongoDB.`,
      hint: 'Check local network connectivity and outbound port 27017.',
    };
  }

  return {
    category: 'UNKNOWN_ERROR',
    message: topMessage,
    hint: 'Check server/.env MONGODB_URI and Atlas cluster status.',
  };
}

export function isDatabaseConnected() {
  return mongoose.connection.readyState === 1;
}

export function getDatabaseState() {
  const target = getDatabaseTargetInfo();
  return {
    status: READY_STATE_LABELS[mongoose.connection.readyState] || 'unknown',
    ready: isDatabaseConnected(),
    configured: Boolean(env.mongodbUri),
    host: target.host,
    database: isDatabaseConnected()
      ? mongoose.connection.name || target.database
      : target.database,
    errorCategory: lastErrorCategory,
    lastError: lastConnectionError,
  };
}

function registerConnectionListeners() {
  if (listenersRegistered) return;
  listenersRegistered = true;

  mongoose.connection.on('disconnected', () => {
    console.warn('[db] MongoDB connection lost (disconnected).');
  });

  mongoose.connection.on('reconnected', () => {
    lastConnectionError = null;
    lastErrorCategory = null;
    console.log(`[db] MongoDB reconnected (${mongoose.connection.name || 'default'}).`);
  });

  mongoose.connection.on('error', (error) => {
    const classified = classifyDatabaseError(error);
    lastErrorCategory = classified.category;
    lastConnectionError = classified.message;
    console.error(`[db] MongoDB runtime error [${classified.category}]: ${classified.message}`);
  });
}

export async function connectDatabase() {
  if (!env.mongodbUri) {
    lastErrorCategory = 'CONFIG_ERROR';
    lastConnectionError = 'MONGODB_URI is not configured in server/.env.';
    console.error(`[db] [${lastErrorCategory}] ${lastConnectionError}`);
    return false;
  }

  const target = getDatabaseTargetInfo();
  if (!target.host) {
    lastErrorCategory = 'CONFIG_ERROR';
    lastConnectionError = 'MONGODB_URI in server/.env is not a valid connection URI.';
    console.error(`[db] [${lastErrorCategory}] ${lastConnectionError}`);
    return false;
  }

  registerConnectionListeners();
  console.log(`[db] Connecting to ${target.protocol}://${target.host} (db: ${target.database})...`);

  try {
    await mongoose.connect(env.mongodbUri, {
      serverSelectionTimeoutMS: 10000,
      connectTimeoutMS: 10000,
      socketTimeoutMS: 45000,
      family: 4,
    });
    lastConnectionError = null;
    lastErrorCategory = null;
    console.log(`[db] Connected to MongoDB (${mongoose.connection.name || 'default'})`);
    return true;
  } catch (error) {
    const classified = classifyDatabaseError(error);
    lastErrorCategory = classified.category;
    lastConnectionError = classified.message;
    console.error(`[db] Connection failed [${classified.category}]: ${classified.message}`);
    console.error(`[db] Hint: ${classified.hint}`);
    return false;
  }
}

export async function disconnectDatabase() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
    console.log('[db] MongoDB connection closed.');
  }
}
