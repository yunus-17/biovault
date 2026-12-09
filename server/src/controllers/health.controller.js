import { getDatabaseState, isDatabaseConnected } from '../config/db.js';

/**
 * Health check endpoint: distinguishes process availability from database readiness.
 * - HTTP 200: Node.js process is active and MongoDB connection is established (ready: true).
 * - HTTP 503: Node.js process is active but MongoDB is disconnected or connecting (ready: false).
 * Never exposes credentials, tokens, or internal stack traces.
 */
export function getHealth(_request, response) {
  const dbReady = isDatabaseConnected();
  const statusCode = dbReady ? 200 : 503;

  response.status(statusCode).json({
    status: dbReady ? 'ok' : 'not_ready',
    ready: dbReady,
    service: 'biovault-api',
    process: {
      status: 'online',
      uptime: Math.floor(process.uptime()),
    },
    database: getDatabaseState(),
  });
}
