import app from './app.js';
import { connectDatabase, disconnectDatabase } from './config/db.js';
import { env } from './config/env.js';
import { ensureSeededServices } from './seed/servicesSeed.js';

let httpServer = null;
let isShuttingDown = false;

async function shutdown(signal) {
  if (isShuttingDown) return;
  isShuttingDown = true;
  console.log(`[server] Received ${signal}. Shutting down gracefully...`);

  const forceTimer = setTimeout(() => {
    console.error('[server] Forced shutdown after timeout.');
    process.exit(1);
  }, 8000);
  forceTimer.unref();

  try {
    if (httpServer) {
      await new Promise((resolve, reject) => {
        httpServer.close((err) => (err ? reject(err) : resolve()));
      });
      console.log('[server] HTTP server closed.');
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
    console.error(
      `[server] BIOVAULT API is NOT ready: MongoDB connection failed. Refusing to listen on port ${env.port}.`,
    );
    process.exit(1);
  }

  try {
    await ensureSeededServices();
  } catch (error) {
    console.warn('[seed] Initial seed check failed:', error?.message);
  }

  httpServer = app.listen(env.port, '0.0.0.0', () => {
    console.log(`BIOVAULT API listening on http://127.0.0.1:${env.port}`);
  });

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

startServer();
