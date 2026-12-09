import app from './app.js';
import { connectDatabase, disconnectDatabase, scheduleReconnect } from './config/db.js';
import { env } from './config/env.js';
import { ensureSeededServices } from './seed/servicesSeed.js';
import { startOutboxWorker, stopOutboxWorker } from './services/email/emailOutboxWorker.js';

let httpServer = null;
let isShuttingDown = false;

async function shutdown(signal) {
  if (isShuttingDown) return;
  isShuttingDown = true;
  console.log(`[server] Received ${signal}. Shutting down gracefully...`);

  // 20s ceiling comfortably exceeds the 15s Apps Script request + 17s worker drain window
  const forceTimer = setTimeout(() => {
    console.error('[server] Forced shutdown after timeout.');
    process.exit(1);
  }, 20000);
  forceTimer.unref();

  try {
    if (httpServer) {
      await new Promise((resolve, reject) => {
        httpServer.close((err) => (err ? reject(err) : resolve()));
      });
      console.log('[server] HTTP server closed.');
    }
    const workerDrain = await stopOutboxWorker({ timeoutMs: 17000 });
    if (!workerDrain.drained) {
      console.warn(
        `[outbox] Shutdown proceeding with ${workerDrain.remainingActive} active job(s); lease expiry will recover safely.`,
      );
    }
    await disconnectDatabase();
    clearTimeout(forceTimer);
    process.exit(0);
  } catch (error) {
    console.error('[server] Error during shutdown:', error?.message || error);
    process.exit(1);
  }
}

async function startServer() {
  const connected = await connectDatabase();

  if (!connected) {
    console.warn(
      `[server] MongoDB initial connection not established. Starting HTTP server in degraded mode on port ${env.port}; background reconnection active.`,
    );
    scheduleReconnect(async () => {
      try {
        await ensureSeededServices();
      } catch (error) {
        console.warn('[seed] Seed check failed on reconnect:', error?.message);
      }
      startOutboxWorker();
    });
  } else {
    try {
      await ensureSeededServices();
    } catch (error) {
      console.warn('[seed] Initial seed check failed:', error?.message);
    }
    startOutboxWorker();
  }

  httpServer = app.listen(env.port, '0.0.0.0', () => {
    console.log(`BIOVAULT API listening on http://127.0.0.1:${env.port}`);
  });

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

startServer();
