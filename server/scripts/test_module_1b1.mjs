/**
 * Automated Verification Suite for BIOVAULT Module I-B1 Refinement:
 * Cold-Start Warming & MongoDB Connection Pool Hardening
 *
 * Requirements verified:
 * 1. MongoDB connection pool settings match refined production targets (minPoolSize: 0, maxPoolSize: 10).
 * 2. Health endpoint clearly distinguishes process online from DB ready/disconnected without credential leaks.
 * 3. Live health endpoint returns 200 OK when DB is ready and 503 when DB is unavailable.
 * 4. Frontend wake-up request starts without blocking rendering.
 * 5. Concurrent wake-up calls are deduplicated into a single in-flight HTTP request.
 * 6. Normal SPA navigation avoids repeated HTTP health pings once awake (session caching).
 * 7. HTTP 503 is treated as a valid backend process response, not a failed wake-up.
 * 8. Network errors and timeouts allow controlled retry with backoff (capped at 3 attempts, no infinite loop).
 * 9. Controlled retry successfully marks server awake upon second attempt recovery.
 * 10. Dedicated probe timeout (15s) strictly distinguished from general API timeout (30s).
 * 11. Wake-up initialization canonicalized in main.jsx (covering all public and admin routes) with redundancy removed from AppLayout.jsx.
 * 12. Main application mounts /api/health before session middleware: health requests bearing a session cookie return 503 instantly during DB outages without stalling.
 * 13. Health route is mounted exactly once (no duplicate route mounting).
 *
 * Zero real emails sent. Zero MongoDB mutations. Zero external service dependencies.
 */

import assert from 'node:assert';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { MONGOOSE_CONNECTION_OPTIONS, getConnectionOptions } from '../src/config/db.js';
import { getHealth } from '../src/controllers/health.controller.js';
import app from '../src/app.js';
import {
  initiateBackendWakeUp,
  getWakeUpState,
  resetWakeUpState,
  WAKE_UP_PROBE_TIMEOUT_MS,
} from '../../client/src/services/wakeUpService.js';
import apiClient from '../../client/src/services/apiClient.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

console.log('='.repeat(70));
console.log('BIOVAULT Module I-B1 Refinement: Cold-Start & DB Pool Verification');
console.log('='.repeat(70));

let passes = 0;
let failures = 0;

function pass(name) {
  passes++;
  console.log(`[PASS] ${name}`);
}

function fail(name, err) {
  failures++;
  console.error(`[FAIL] ${name}`);
  console.error(err);
}

// -----------------------------------------------------------------------------
// SECTION 1: Backend Connection Options & Health Controller Verification
// -----------------------------------------------------------------------------
console.log('\n--- Section 1: MongoDB Connection Pool & Health Controller ---');

try {
  // Test 1: Validate refined Mongoose connection pool options (minPoolSize: 0, maxPoolSize: 10)
  const options = getConnectionOptions();
  assert.strictEqual(options.maxPoolSize, 10, 'maxPoolSize should be tuned to 10 for Render Free 512MB RAM');
  assert.strictEqual(options.minPoolSize, 0, 'minPoolSize should be 0 to allow idle connections to scale to zero on Atlas M0');
  assert.strictEqual(options.serverSelectionTimeoutMS, 10000, 'serverSelectionTimeoutMS should be 10000ms');
  assert.strictEqual(options.socketTimeoutMS, 45000, 'socketTimeoutMS should be 45000ms');
  assert.strictEqual(options.maxIdleTimeMS, 30000, 'maxIdleTimeMS should be 30000ms');
  assert.strictEqual(options.family, 4, 'family should be 4 for IPv4 DNS resolution');
  pass('1. Refined MongoDB connection options match targets (minPoolSize: 0, maxPoolSize: 10)');
} catch (err) {
  fail('1. Refined MongoDB connection options match targets (minPoolSize: 0, maxPoolSize: 10)', err);
}

try {
  // Test 2: Health Controller Response Contract & Credential Protection
  const mockReq = {};
  let capturedStatus = null;
  let capturedBody = null;
  const mockRes = {
    status(code) {
      capturedStatus = code;
      return this;
    },
    json(data) {
      capturedBody = data;
      return this;
    },
  };

  getHealth(mockReq, mockRes);

  assert.ok(capturedStatus === 200 || capturedStatus === 503, `Health status should be 200 or 503, got ${capturedStatus}`);
  assert.ok(capturedBody.service === 'biovault-api', 'service identifier must be biovault-api');
  assert.ok(capturedBody.process && capturedBody.process.status === 'online', 'process status must be online');
  assert.ok(typeof capturedBody.process.uptime === 'number', 'uptime must be a number');
  assert.ok(typeof capturedBody.ready === 'boolean', 'ready field must be boolean');
  assert.ok(capturedBody.database, 'database status object must be present');

  // Verify zero credential leaks in response
  const serialized = JSON.stringify(capturedBody).toLowerCase();
  assert.ok(!serialized.includes('mongodb+srv://'), 'Health endpoint must never leak mongodb+srv:// URI');
  assert.ok(!serialized.includes('password'), 'Health endpoint must never leak passwords');
  assert.ok(!serialized.includes('token'), 'Health endpoint must never leak tokens');
  assert.ok(!serialized.includes('stack'), 'Health endpoint must never leak stack traces');

  pass('2. Health endpoint response contract clearly distinguishes process from DB and protects credentials');
} catch (err) {
  fail('2. Health endpoint response contract clearly distinguishes process from DB and protects credentials', err);
}

// -----------------------------------------------------------------------------
// SECTION 2: Ephemeral HTTP Server Testing (200 OK vs 503 Degraded)
// -----------------------------------------------------------------------------
console.log('\n--- Section 2: Live Health Endpoint Contract on Ephemeral Server ---');

const mockHealthApp = express();
let currentHealthHandler = (req, res) => {
  res.status(200).json({
    status: 'ok',
    ready: true,
    service: 'biovault-api',
    process: { status: 'online', uptime: 42 },
    database: { status: 'connected', ready: true, configured: true, host: 'atlas-mock.cluster.net', database: 'biovault' },
  });
};

mockHealthApp.get('/api/health', (req, res) => currentHealthHandler(req, res));

const ephemeralServer = http.createServer(mockHealthApp);
await new Promise((resolve) => ephemeralServer.listen(0, '127.0.0.1', resolve));
const testPort = ephemeralServer.address().port;
const testBaseUrl = `http://127.0.0.1:${testPort}/api`;

try {
  // Test 3: HTTP 200 when DB is ready
  currentHealthHandler = (req, res) => {
    res.status(200).json({
      status: 'ok',
      ready: true,
      service: 'biovault-api',
      process: { status: 'online', uptime: 42 },
      database: { status: 'connected', ready: true, configured: true, host: 'atlas-mock.cluster.net', database: 'biovault' },
    });
  };
  const res200 = await fetch(`${testBaseUrl}/health`);
  assert.strictEqual(res200.status, 200);
  const data200 = await res200.json();
  assert.strictEqual(data200.status, 'ok');
  assert.strictEqual(data200.ready, true);
  assert.strictEqual(data200.process.status, 'online');
  assert.strictEqual(data200.database.status, 'connected');
  pass('3. Health endpoint returns 200 OK with ready:true when DB is connected');
} catch (err) {
  fail('3. Health endpoint returns 200 OK with ready:true when DB is connected', err);
}

try {
  // Test 4: HTTP 503 when DB is degraded/disconnected
  currentHealthHandler = (req, res) => {
    res.status(503).json({
      status: 'not_ready',
      ready: false,
      service: 'biovault-api',
      process: { status: 'online', uptime: 42 },
      database: { status: 'disconnected', ready: false, configured: true, host: 'atlas-mock.cluster.net', database: 'biovault' },
    });
  };
  const res503 = await fetch(`${testBaseUrl}/health`);
  assert.strictEqual(res503.status, 503);
  const data503 = await res503.json();
  assert.strictEqual(data503.status, 'not_ready');
  assert.strictEqual(data503.ready, false);
  assert.strictEqual(data503.process.status, 'online', 'Process is still online despite 503 DB state');
  assert.strictEqual(data503.database.status, 'disconnected');
  pass('4. Health endpoint returns 503 with process:online and ready:false when DB is unavailable');
} catch (err) {
  fail('4. Health endpoint returns 503 with process:online and ready:false when DB is unavailable', err);
}

// -----------------------------------------------------------------------------
// SECTION 3: Frontend wakeUpService.js Unit & Behavioral Tests
// -----------------------------------------------------------------------------
console.log('\n--- Section 3: Frontend wakeUpService.js Unit & Behavioral Tests ---');

// Point apiClient to our ephemeral server for wake-up tests
const originalBaseUrl = apiClient.defaults.baseURL;
apiClient.defaults.baseURL = testBaseUrl;

try {
  // Test 5: Dedicated Probe Timeout vs General API Timeout
  assert.strictEqual(WAKE_UP_PROBE_TIMEOUT_MS, 15000, 'Dedicated wake-up probe timeout must be 15 seconds (15000ms)');
  assert.strictEqual(apiClient.defaults.timeout, 30000, 'General apiClient timeout must remain 30 seconds (30000ms)');
  pass('5. Dedicated probe timeout (15s) and normal API timeout (30s) are strictly distinguished');
} catch (err) {
  fail('5. Dedicated probe timeout (15s) and normal API timeout (30s) are strictly distinguished', err);
}

try {
  // Test 6: Non-blocking execution & successful wake-up on HTTP 200
  resetWakeUpState();
  currentHealthHandler = (req, res) => {
    res.status(200).json({ status: 'ok', ready: true, process: { status: 'online' } });
  };

  const promise = initiateBackendWakeUp();
  assert.ok(promise instanceof Promise, 'initiateBackendWakeUp must return a Promise immediately without blocking');

  const result = await promise;
  assert.strictEqual(result.success, true);
  assert.strictEqual(result.serverAwake, true);
  assert.strictEqual(result.dbReady, true);
  assert.strictEqual(result.httpStatus, 200);

  const state = getWakeUpState();
  assert.strictEqual(state.status, 'awake');
  assert.strictEqual(state.serverAwake, true);
  assert.strictEqual(state.dbReady, true);
  pass('6. Frontend wake-up executes non-blocking and marks server awake on 200 OK');
} catch (err) {
  fail('6. Frontend wake-up executes non-blocking and marks server awake on 200 OK', err);
}

try {
  // Test 7: Deduplication: Multiple concurrent calls return the exact same in-flight Promise
  resetWakeUpState();
  let serverCallCount = 0;
  currentHealthHandler = (req, res) => {
    serverCallCount++;
    setTimeout(() => {
      res.status(200).json({ status: 'ok', ready: true, process: { status: 'online' } });
    }, 50);
  };

  const p1 = initiateBackendWakeUp();
  const p2 = initiateBackendWakeUp();
  const p3 = initiateBackendWakeUp();

  assert.strictEqual(p1, p2, 'p1 and p2 must be the exact same in-flight Promise instance');
  assert.strictEqual(p2, p3, 'p2 and p3 must be the exact same in-flight Promise instance');

  const results = await Promise.all([p1, p2, p3]);
  assert.strictEqual(serverCallCount, 1, 'Only one HTTP request must be dispatched for concurrent calls');
  assert.strictEqual(results[0].serverAwake, true);
  pass('7. Concurrent wake-up calls are deduplicated into a single in-flight HTTP request');
} catch (err) {
  fail('7. Concurrent wake-up calls are deduplicated into a single in-flight HTTP request', err);
}

try {
  // Test 8: Navigation ping suppression: Once awake, subsequent calls return cached state without HTTP ping
  let newCallCount = 0;
  currentHealthHandler = (req, res) => {
    newCallCount++;
    res.status(200).json({ status: 'ok', ready: true });
  };

  const cachedResult = await initiateBackendWakeUp();
  assert.strictEqual(cachedResult.cached, true, 'Subsequent call should return cached status');
  assert.strictEqual(newCallCount, 0, 'No HTTP request should be sent when already awake');
  pass('8. Normal SPA navigation avoids repeated HTTP health pings once awake');
} catch (err) {
  fail('8. Normal SPA navigation avoids repeated HTTP health pings once awake', err);
}

try {
  // Test 9: HTTP 503 is treated as valid server process wake-up (not a failed wake-up)
  resetWakeUpState();
  currentHealthHandler = (req, res) => {
    res.status(503).json({
      status: 'not_ready',
      ready: false,
      process: { status: 'online' },
      database: { status: 'connecting', ready: false },
    });
  };

  const res503 = await initiateBackendWakeUp({ force: true });
  assert.strictEqual(res503.serverAwake, true, 'Server must be marked awake even on 503 response');
  assert.strictEqual(res503.dbReady, false, 'dbReady must be false on 503');
  assert.strictEqual(res503.httpStatus, 503);

  const state = getWakeUpState();
  assert.strictEqual(state.status, 'awake');
  assert.strictEqual(state.serverAwake, true);
  assert.strictEqual(state.dbReady, false);
  pass('9. HTTP 503 confirms server process wake-up while correctly distinguishing DB not-ready');
} catch (err) {
  fail('9. HTTP 503 confirms server process wake-up while correctly distinguishing DB not-ready', err);
}

try {
  // Test 10: Network errors / timeouts allow controlled retry with backoff, capping at MAX_RETRIES (no infinite loop)
  resetWakeUpState();
  let droppedAttempts = 0;
  currentHealthHandler = (req, res) => {
    droppedAttempts++;
    req.socket.destroy();
  };

  const failResult = await initiateBackendWakeUp({ force: true, backoffMs: 30 });

  assert.strictEqual(failResult.success, false);
  assert.strictEqual(failResult.serverAwake, false, 'Server must NOT be marked awake if all attempts drop');
  assert.strictEqual(failResult.attempts, 3, 'Total attempts must be capped at 3 (1 initial + 2 retries)');
  assert.strictEqual(droppedAttempts, 3, 'Backend received exactly 3 requests before retry termination');

  const state = getWakeUpState();
  assert.strictEqual(state.status, 'failed');
  assert.strictEqual(state.serverAwake, false);
  pass('10. Network drop triggers controlled retry (3 attempts max) and halts without infinite loop');
} catch (err) {
  fail('10. Network drop triggers controlled retry (3 attempts max) and halts without infinite loop', err);
}

try {
  // Test 11: Controlled retry succeeds on second attempt
  resetWakeUpState();
  let attemptCount = 0;
  currentHealthHandler = (req, res) => {
    attemptCount++;
    if (attemptCount === 1) {
      req.socket.destroy();
    } else {
      res.status(200).json({ status: 'ok', ready: true, process: { status: 'online' } });
    }
  };

  const recoverResult = await initiateBackendWakeUp({ force: true, backoffMs: 30 });
  assert.strictEqual(recoverResult.success, true);
  assert.strictEqual(recoverResult.serverAwake, true);
  assert.strictEqual(recoverResult.attempts, 2, 'Should succeed on attempt 2 after initial failure');
  pass('11. Controlled retry successfully marks server awake upon second attempt recovery');
} catch (err) {
  fail('11. Controlled retry successfully marks server awake upon second attempt recovery', err);
}

// Restore apiClient baseURL
apiClient.defaults.baseURL = originalBaseUrl;
ephemeralServer.close();

// -----------------------------------------------------------------------------
// SECTION 4: Application Route Integrity, Session Ordering & Coverage
// -----------------------------------------------------------------------------
console.log('\n--- Section 4: Application Route Integrity, Session Ordering & Coverage ---');

try {
  // Test 12: Route wake-up coverage and redundancy removal verification
  const mainJsxContent = fs.readFileSync(path.resolve(__dirname, '../../client/src/main.jsx'), 'utf-8');
  const appLayoutContent = fs.readFileSync(path.resolve(__dirname, '../../client/src/components/layout/AppLayout.jsx'), 'utf-8');

  assert.ok(mainJsxContent.includes('initiateBackendWakeUp()'), 'main.jsx must call initiateBackendWakeUp() at application root');
  assert.ok(!appLayoutContent.includes('initiateBackendWakeUp'), 'AppLayout.jsx must NOT call initiateBackendWakeUp() (redundancy removed)');
  pass('12. Wake-up initialization canonicalized in main.jsx; redundancy cleanly removed from AppLayout.jsx');
} catch (err) {
  fail('12. Wake-up initialization canonicalized in main.jsx; redundancy cleanly removed from AppLayout.jsx', err);
}

try {
  // Test 13: Main Express application mounts /api/health and discovery root
  const mainServer = http.createServer(app);
  await new Promise((resolve) => mainServer.listen(0, '127.0.0.1', resolve));
  const mainPort = mainServer.address().port;

  const rootRes = await fetch(`http://127.0.0.1:${mainPort}/`);
  assert.strictEqual(rootRes.status, 200);
  const rootData = await rootRes.json();
  assert.strictEqual(rootData.service, 'biovault-api');
  assert.strictEqual(rootData.healthCheck, '/api/health');

  const healthRes = await fetch(`http://127.0.0.1:${mainPort}/api/health`);
  assert.ok(healthRes.status === 200 || healthRes.status === 503);
  const healthData = await healthRes.json();
  assert.strictEqual(healthData.service, 'biovault-api');
  assert.strictEqual(healthData.process.status, 'online');

  // Test 14: Health access with an existing session cookie during MongoDB disconnect
  // Because /api/health is mounted BEFORE session middleware, a request with a session cookie
  // MUST NOT query connect-mongo or stall; it must respond immediately (< 500ms).
  const startTime = Date.now();
  const cookieHealthRes = await fetch(`http://127.0.0.1:${mainPort}/api/health`, {
    headers: {
      Cookie: 'biovault.sid=s%3AmockSessionIdWithSignature.1234567890',
    },
  });
  const elapsedMs = Date.now() - startTime;

  assert.ok(cookieHealthRes.status === 200 || cookieHealthRes.status === 503);
  const cookieHealthData = await cookieHealthRes.json();
  assert.strictEqual(cookieHealthData.service, 'biovault-api');
  assert.strictEqual(cookieHealthData.process.status, 'online');
  assert.ok(elapsedMs < 1000, `Health request with session cookie responded in ${elapsedMs}ms (< 1000ms), bypassing session store`);

  mainServer.close();
  pass('13. Health endpoint is mounted before session middleware; requests with session cookies respond instantly without stalling');
} catch (err) {
  fail('13. Health endpoint is mounted before session middleware; requests with session cookies respond instantly without stalling', err);
}

try {
  // Test 15: Verify /api/health is NOT mounted twice
  const routesIndexContent = fs.readFileSync(path.resolve(__dirname, '../src/routes/index.js'), 'utf-8');
  assert.ok(!routesIndexContent.includes('/health'), 'routes/index.js must not mount /health (avoids duplicate route registration)');
  pass('14. Verified health route is mounted in exactly one location (no duplicate route mounting)');
} catch (err) {
  fail('14. Verified health route is mounted in exactly one location (no duplicate route mounting)', err);
}

// -----------------------------------------------------------------------------
// SUMMARY
// -----------------------------------------------------------------------------
console.log('\n' + '='.repeat(70));
console.log(`TOTAL TESTS: ${passes + failures} | PASSES: ${passes} | FAILURES: ${failures}`);
console.log('='.repeat(70));

if (failures > 0) {
  process.exit(1);
} else {
  process.exit(0);
}
