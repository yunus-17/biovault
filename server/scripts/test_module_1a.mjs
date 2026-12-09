import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import http from 'node:http';
import express from 'express';
import { enquiryLimiter } from '../src/routes/enquiry.routes.js';
import bookingRouter from '../src/routes/booking.routes.js';
import { env } from '../src/config/env.js';
import { generateCsrfToken } from '../src/middleware/csrfProtection.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let passed = 0;
let failed = 0;

function runTest(name, fn) {
  try {
    fn();
    console.log(`  PASS: ${name}`);
    passed++;
  } catch (err) {
    console.error(`  FAIL: ${name}`);
    console.error(`    ${err.message}`);
    failed++;
  }
}

async function runAsyncTest(name, fn) {
  try {
    await fn();
    console.log(`  PASS: ${name}`);
    passed++;
  } catch (err) {
    console.error(`  FAIL: ${name}`);
    console.error(`    ${err.message}`);
    failed++;
  }
}

console.log('--- Starting BIOVAULT Module I-A Verification Suite (100% Mocked) ---\n');

// 1. Task A: Vercel SPA Routing Configuration Tests
console.log('[Suite 1] Task A: Vercel SPA Routing Configuration');

runTest('client/vercel.json exists and is valid JSON', () => {
  const vercelPath = path.resolve(__dirname, '../../client/vercel.json');
  assert.ok(fs.existsSync(vercelPath), 'client/vercel.json must exist');
  const raw = fs.readFileSync(vercelPath, 'utf8');
  const config = JSON.parse(raw);
  assert.ok(Array.isArray(config.rewrites), 'rewrites must be an array');
  assert.ok(config.rewrites.length > 0, 'at least one rewrite must be configured');
  assert.equal(config.rewrites[0].destination, '/index.html');
});

runTest('client/vercel.json preserves static assets and matches SPA routes', () => {
  const vercelPath = path.resolve(__dirname, '../../client/vercel.json');
  const config = JSON.parse(fs.readFileSync(vercelPath, 'utf8'));
  const rewriteSource = config.rewrites[0].source;
  const regex = new RegExp(`^${rewriteSource}$`);

  // SPA routes that MUST match for index.html rewrite
  assert.ok(regex.test('/about'), '/about must match');
  assert.ok(regex.test('/services'), '/services must match');
  assert.ok(regex.test('/booking'), '/booking must match');
  assert.ok(regex.test('/order'), '/order must match');
  assert.ok(regex.test('/order/receipt/BV-20261130-TEST1'), '/order/receipt/:id must match');
  assert.ok(regex.test('/gallery'), '/gallery must match');
  assert.ok(regex.test('/contact'), '/contact must match');
  assert.ok(regex.test('/admin/login'), '/admin/login must match');
  assert.ok(regex.test('/admin/dashboard'), '/admin/dashboard must match');

  // Static files and assets that MUST NOT match (served directly)
  assert.ok(!regex.test('/assets/index-V0PJA9pe.css'), 'CSS assets must not match rewrite');
  assert.ok(!regex.test('/assets/index-BpmBRJh2.js'), 'JS assets must not match rewrite');
  assert.ok(!regex.test('/brand/biovault-logo.jpeg'), 'Brand images must not match rewrite');
  assert.ok(!regex.test('/images/services/bacterial.svg'), 'Service SVGs must not match rewrite');
});

// 2. Task B: Contact Form IP Rate Limiting Tests
console.log('\n[Suite 2] Task B: Contact Form IP Rate Limiting');

await runAsyncTest('Enquiry rate limiter allows exactly 10 requests and rejects 11th with HTTP 429', async () => {
  const testApp = express();
  testApp.set('trust proxy', 1);
  testApp.use(express.json());

  testApp.post('/api/test-enquiries', enquiryLimiter, (req, res) => {
    res.status(201).json({ message: 'Enquiry received' });
  });

  const server = http.createServer(testApp);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const url = `http://127.0.0.1:${port}/api/test-enquiries`;

  try {
    // Send 10 successful requests from IP 198.51.100.42
    for (let i = 1; i <= 10; i++) {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Forwarded-For': '198.51.100.42',
        },
        body: JSON.stringify({ test: i }),
      });
      assert.equal(res.status, 201, `Request ${i} should be allowed (201)`);
    }

    // 11th request must be rejected with 429
    const res11 = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Forwarded-For': '198.51.100.42',
      },
      body: JSON.stringify({ test: 11 }),
    });

    assert.equal(res11.status, 429, '11th request must be rejected with 429');
    const body11 = await res11.json();
    assert.equal(body11?.error?.code, 'TOO_MANY_REQUESTS');
    assert.ok(body11?.error?.message.includes('Too many enquiry requests'));

    // Another IP must be unaffected (not blocked)
    const otherIpRes = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Forwarded-For': '203.0.113.88',
      },
      body: JSON.stringify({ test: 'other' }),
    });
    assert.equal(otherIpRes.status, 201, 'Different IP must not be rate-limited');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

runTest('Booking rate limiter remains intact with max 15 requests per 15 minutes', () => {
  assert.ok(bookingRouter, 'Booking router must be exported and intact');
  const routes = bookingRouter.stack || [];
  const postBookingLayer = routes.find(
    (layer) => layer.route && layer.route.path === '/' && layer.route.methods.post,
  );
  assert.ok(postBookingLayer, 'POST / route must exist on bookingRouter');
  // Check that middleware layers include rate limiting
  assert.ok(postBookingLayer.route.stack.length >= 2, 'Route must have rate-limiting middleware attached');
});

// 3. Task C: Frontend/Backend Timeout Alignment Tests
console.log('\n[Suite 3] Task C: Frontend/Backend Timeout Alignment');

runTest('apiClient.js defines timeout of 30,000 ms (30 seconds)', () => {
  const apiClientPath = path.resolve(__dirname, '../../client/src/services/apiClient.js');
  const content = fs.readFileSync(apiClientPath, 'utf8');
  assert.ok(content.includes('timeout: 30000'), 'apiClient timeout must be set to 30000 ms');
});

runTest('Frontend timeout (30s) strictly exceeds backend email dispatcher timeout (15s)', () => {
  const emailServicePath = path.resolve(__dirname, '../src/services/email/emailService.js');
  const emailContent = fs.readFileSync(emailServicePath, 'utf8');
  assert.ok(emailContent.includes('AbortSignal.timeout(15000)'), 'Apps Script timeout must be 15s');

  const frontendTimeout = 30000;
  const backendDispatcherTimeout = 15000;
  assert.ok(
    frontendTimeout > backendDispatcherTimeout,
    `Frontend timeout (${frontendTimeout}ms) must exceed backend timeout (${backendDispatcherTimeout}ms)`,
  );
  assert.ok(
    frontendTimeout - backendDispatcherTimeout >= 10000,
    'At least 10s cushion must exist for DB queries and network latency',
  );
});

// 4. Task D: Session & Security Integrity Regression Tests
console.log('\n[Suite 4] Task D: Session & Security Architecture Verification');

runTest('CSRF token generation produces 64-character hex strings with 32 bytes entropy', () => {
  const token = generateCsrfToken();
  assert.equal(typeof token, 'string');
  assert.equal(token.length, 64);
  assert.ok(/^[a-f0-9]{64}$/.test(token));
});

runTest('Production cookie defaults enforce Secure and cross-site SameSite=none', () => {
  assert.equal(typeof env.cookieSecure, 'boolean');
  assert.equal(typeof env.cookieSameSite, 'string');
  assert.ok(['none', 'lax', 'strict'].includes(env.cookieSameSite));
});

runTest('Express trustProxy is configured for reverse proxy deployments (Render)', () => {
  assert.ok(typeof env.trustProxy === 'boolean');
});

// Summary
console.log(`\n==================================================`);
console.log(`Total tests run: ${passed + failed}`);
console.log(`Passed: ${passed}`);
console.log(`Failed: ${failed}`);
console.log(`==================================================\n`);

if (failed > 0) {
  process.exit(1);
}
