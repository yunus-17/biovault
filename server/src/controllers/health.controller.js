import { getDatabaseState, isDatabaseConnected } from '../config/db.js';

export function getHealth(_request, response) {
  const dbReady = isDatabaseConnected();
  const statusCode = dbReady ? 200 : 503;

  response.status(statusCode).json({
    status: dbReady ? 'ok' : 'not_ready',
    ready: dbReady,
    service: 'biovault-api',
    database: getDatabaseState(),
  });
}
