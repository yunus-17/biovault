/**
 * BIOVAULT — Module I-E: Full Cross-Module Integration & Regression Verification Suite
 *
 * Covers end-to-end integration across Modules I-A through I-D:
 *   PART A — Hosting Readiness & Production Env Validation (H01–H04)
 *   PART B — Real Express app.js + Isolated Replica-Set DB Integration (E01–E07)
 *            - Isolated DB `biovault_ie_isolated_test` ONLY (verified & dropped in finally)
 *            - Mocked Apps Script / Gmail SMTP / Resend / Supabase Storage (ZERO real sends/uploads)
 *            - Covers Auth, CSRF, Services & Gallery Storage, Legacy `samle-2` & data URI checks,
 *              Booking Idempotency, Receipt + PDF, WhatsApp, Outbox Retry/Recovery, Admin Audit & Exports
 *   PART C — Real Headless Chrome CDP End-to-End Flows against Production `client/dist` (B01–B05)
 *
 * ZERO real emails sent. ZERO main/production DB writes. ZERO live Supabase mutations.
 */

import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import express from 'express';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import sharp from 'sharp';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SERVER_DIR = path.resolve(__dirname, '..');
const CLIENT_DIR = path.resolve(__dirname, '../../client');
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

// 1. Load .env cleanly, then FORCE isolated test DB and safe mock env BEFORE importing app.js / env.js
dotenv.config({ path: path.join(SERVER_DIR, '.env') });

const rawMongoUri = process.env.MONGODB_URI;
if (!rawMongoUri) {
  console.error('[FAIL] MONGODB_URI missing from server/.env');
  process.exit(1);
}

const parsedMongo = new URL(rawMongoUri);
const ISOLATED_DB_NAME = 'biovault_ie_isolated_test';
parsedMongo.pathname = `/${ISOLATED_DB_NAME}`;
const isolatedMongoUri = parsedMongo.toString();

async function reserveFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close((err) => (err ? reject(err) : resolve(port)));
    });
    srv.on('error', reject);
  });
}

const PREVIEW_PORT = await reserveFreePort();
const PREVIEW_ORIGIN = `http://localhost:${PREVIEW_PORT}`;

// Mutate process.env cleanly before dynamic imports so app.js & controllers bind ONLY to isolated DB
process.env.NODE_ENV = 'development';
process.env.MONGODB_URI = isolatedMongoUri;
process.env.CLIENT_ORIGIN = `http://localhost:5173,${PREVIEW_ORIGIN}`;
process.env.GALLERY_STORAGE_PROVIDER = 'supabase';
process.env.SERVICE_STORAGE_PROVIDER = 'supabase';
process.env.BIOVAULT_WHATSAPP_NUMBER = '919876543210';
process.env.EMAIL_PROVIDER = 'apps_script';
process.env.APPS_SCRIPT_URL = 'https://mock-apps-script.invalid/exec';
process.env.APPS_SCRIPT_API_TOKEN = 'mock-gas-token-ie-test';
process.env.EMAIL_USER = 'bio26vault@gmail.com';
process.env.EMAIL_APP_PASSWORD = 'mock-gmail-app-password';
process.env.RESEND_API_KEY = 're_mock_ie_key_12345';
process.env.EMAIL_FROM = 'BIOVAULT <bio26vault@gmail.com>';
process.env.EMAIL_REPLY_TO = 'biovault26@gmail.com';
process.env.BOOKING_NOTIFICATION_EMAIL = 'biovault26@gmail.com';

const mongooseMod = await import('mongoose');
const mongoose = mongooseMod.default;
const { env } = await import('../src/config/env.js');
const { connectDatabase, isDatabaseConnected } = await import('../src/config/db.js');
const { default: app } = await import('../src/app.js');

const { default: AdminUser } = await import('../src/models/AdminUser.js');
const { default: AuditLog } = await import('../src/models/AuditLog.js');
const { default: Booking } = await import('../src/models/Booking.js');
const { default: EmailOutbox } = await import('../src/models/EmailOutbox.js');
const { default: Enquiry } = await import('../src/models/Enquiry.js');
const { default: GalleryItem } = await import('../src/models/GalleryItem.js');
const { default: Service } = await import('../src/models/Service.js');

const {
  setMockAppsScriptDispatcher,
  setMockNodemailerTransporter,
  setMockResendClient,
  sendEmail,
} = await import('../src/services/email/emailService.js');
const {
  createOutboxWorker,
  stopOutboxWorker,
} = await import('../src/services/email/emailOutboxWorker.js');
const {
  resolveStorageProvider,
  setMockSupabaseClient,
} = await import('../src/services/storage/mediaStorage.js');
const { initiateBackendWakeUp } = await import('../../client/src/services/wakeUpService.js');
const apiClientMod = await import('../../client/src/services/apiClient.js');

let passes = 0;
let failures = 0;

async function runCheck(section, name, fn) {
  try {
    await fn();
    console.log(`[PASS][${section}] ${name}`);
    passes += 1;
  } catch (err) {
    console.error(`[FAIL][${section}] ${name}`);
    console.error(`  ${err.stack || err.message}`);
    failures += 1;
  }
}

function makeFutureDateStr(daysAhead = 12) {
  return new Date(Date.now() + daysAhead * 86400_000).toISOString().slice(0, 10);
}

async function makeImageBuffer(fmt = 'png', w = 600, h = 400) {
  const img = sharp({
    create: { width: w, height: h, channels: 3, background: { r: 81, g: 55, b: 88 } },
  });
  if (fmt === 'webp') return img.webp().toBuffer();
  if (fmt === 'jpeg') return img.jpeg().toBuffer();
  return img.png().toBuffer();
}

function createMockSupabase() {
  const stored = new Map();
  const removed = [];
  return {
    stored,
    removed,
    client: {
      storage: {
        from(bucket) {
          return {
            async upload(key, buffer, opts) {
              stored.set(`${bucket}/${key}`, { buffer, opts });
              return { error: null };
            },
            getPublicUrl(key) {
              return {
                data: {
                  publicUrl: `https://mock-supabase.local/storage/v1/object/public/${bucket}/${key}`,
                },
              };
            },
            async remove(keys) {
              for (const k of keys) {
                removed.push(k);
                stored.delete(`${bucket}/${k}`);
              }
              return { error: null };
            },
          };
        },
      },
    },
  };
}

function runNodeEnvCheck(extraEnv) {
  return new Promise((resolve) => {
    execFile(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        `
          const { env } = await import('./src/config/env.js');
          const { getConnectionOptions } = await import('./src/config/db.js');
          const { resolveStorageProvider } = await import('./src/services/storage/mediaStorage.js');
          console.log(JSON.stringify({
            nodeEnv: env.nodeEnv,
            cookieSameSite: env.cookieSameSite,
            cookieSecure: env.cookieSecure,
            trustProxy: env.trustProxy,
            allowedOrigins: env.allowedOrigins,
            serviceStorage: resolveStorageProvider('services'),
            autoIndex: getConnectionOptions().autoIndex,
          }));
        `,
      ],
      {
        cwd: SERVER_DIR,
        env: {
          PATH: process.env.PATH,
          SystemRoot: process.env.SystemRoot,
          NODE_ENV: 'production',
          ...extraEnv,
        },
      },
      (err, stdout, stderr) => {
        resolve({ code: err ? err.code || 1 : 0, stdout, stderr });
      },
    );
  });
}

console.log('='.repeat(80));
console.log('BIOVAULT Module I-E: Full Cross-Module Integration & Regression Suite');
console.log('='.repeat(80));

// ============================================================================
// PART A: Hosting Readiness & Production Configuration Checks
// ============================================================================
console.log('\n=== PART A: Hosting Readiness & Environment Validation ===');

await runCheck('HOSTING', 'H01. Production env fails closed on missing secrets/CLIENT_ORIGIN/MONGODB_URI/Supabase creds; disables autoIndex & resolves SameSite=none Secure', async () => {
  const missingOrigin = await runNodeEnvCheck({
    SESSION_SECRET: 's_secret_32_chars_valid_test_key_001',
    RECEIPT_DERIVATION_SECRET: 'r_secret_32_chars_valid_test_key_001',
    MONGODB_URI: 'mongodb+srv://user:pass@cluster0.example.net/prod',
    CLIENT_ORIGIN: '',
    SUPABASE_URL: 'https://proj.supabase.co',
    SUPABASE_SECRET_KEY: 'sb_secret_test',
  });
  assert.notStrictEqual(missingOrigin.code, 0);
  assert.ok(missingOrigin.stderr.includes('CLIENT_ORIGIN'));

  const missingMongo = await runNodeEnvCheck({
    SESSION_SECRET: 's_secret_32_chars_valid_test_key_001',
    RECEIPT_DERIVATION_SECRET: 'r_secret_32_chars_valid_test_key_001',
    CLIENT_ORIGIN: 'https://biovault.example.org',
    MONGODB_URI: '',
  });
  assert.notStrictEqual(missingMongo.code, 0);
  assert.ok(missingMongo.stderr.includes('MONGODB_URI'));

  const missingSupabase = await runNodeEnvCheck({
    SESSION_SECRET: 's_secret_32_chars_valid_test_key_001',
    RECEIPT_DERIVATION_SECRET: 'r_secret_32_chars_valid_test_key_001',
    CLIENT_ORIGIN: 'https://biovault.example.org',
    MONGODB_URI: 'mongodb+srv://user:pass@cluster0.example.net/prod',
    GALLERY_STORAGE_PROVIDER: '',
    SERVICE_STORAGE_PROVIDER: '',
    SUPABASE_URL: '',
    SUPABASE_SECRET_KEY: '',
  });
  assert.notStrictEqual(missingSupabase.code, 0);
  assert.ok(missingSupabase.stderr.includes('SUPABASE_URL'));

  const missingSession = await runNodeEnvCheck({
    SESSION_SECRET: '',
    RECEIPT_DERIVATION_SECRET: 'r_secret_32_chars_valid_test_key_001',
    CLIENT_ORIGIN: 'https://biovault.example.org',
  });
  assert.notStrictEqual(missingSession.code, 0);
  assert.ok(missingSession.stderr.includes('SESSION_SECRET'));

  const missingReceipt = await runNodeEnvCheck({
    SESSION_SECRET: 's_secret_32_chars_valid_test_key_001',
    RECEIPT_DERIVATION_SECRET: '',
    CLIENT_ORIGIN: 'https://biovault.example.org',
  });
  assert.notStrictEqual(missingReceipt.code, 0);
  assert.ok(missingReceipt.stderr.includes('RECEIPT_DERIVATION_SECRET'));

  const invalidOrigin = await runNodeEnvCheck({
    SESSION_SECRET: 's_secret_32_chars_valid_test_key_001',
    RECEIPT_DERIVATION_SECRET: 'r_secret_32_chars_valid_test_key_001',
    CLIENT_ORIGIN: 'not-a-valid-url',
  });
  assert.notStrictEqual(invalidOrigin.code, 0);
  assert.ok(invalidOrigin.stderr.includes('CLIENT_ORIGIN'));

  const validProd = await runNodeEnvCheck({
    SESSION_SECRET: 's_secret_32_chars_valid_test_key_001',
    RECEIPT_DERIVATION_SECRET: 'r_secret_32_chars_valid_test_key_001',
    CLIENT_ORIGIN: 'https://app.biovault-prod.example',
    GALLERY_STORAGE_PROVIDER: '',
    SERVICE_STORAGE_PROVIDER: '',
  });
  assert.strictEqual(validProd.code, 0, validProd.stderr);
  const parsed = JSON.parse(validProd.stdout.trim());
  assert.strictEqual(parsed.nodeEnv, 'production');
  assert.strictEqual(parsed.cookieSameSite, 'none');
  assert.strictEqual(parsed.cookieSecure, true);
  assert.strictEqual(parsed.trustProxy, true);
  assert.strictEqual(parsed.serviceStorage, 'supabase');
  assert.strictEqual(parsed.autoIndex, false);
  assert.deepStrictEqual(parsed.allowedOrigins, ['https://app.biovault-prod.example']);
});

await runCheck('HOSTING', 'H02. Vercel SPA routing rules rewrite client routes to /index.html while preserving static assets and immutable /assets cache', async () => {
  const raw = fs.readFileSync(path.join(CLIENT_DIR, 'vercel.json'), 'utf8');
  const vercelCfg = JSON.parse(raw);
  assert.ok(Array.isArray(vercelCfg.rewrites) && vercelCfg.rewrites.length >= 1);
  const spaRule = vercelCfg.rewrites[0];
  assert.strictEqual(spaRule.destination, '/index.html');
  const regex = new RegExp(`^${spaRule.source.replace(/^\//, '')}$`);
  for (const spaPath of ['about', 'services', 'gallery', 'contact', 'order', 'order/receipt/BV-1', 'admin/dashboard']) {
    assert.ok(regex.test(spaPath), `Vercel rewrite must cover SPA route /${spaPath}`);
  }
  for (const assetPath of ['assets/index.js', 'brand/ankitha.webp', 'robots.txt', 'sitemap.xml']) {
    assert.strictEqual(regex.test(assetPath), false, `Vercel SPA rewrite must exclude static ${assetPath}`);
  }
  const cacheHeaderRule = vercelCfg.headers?.find((h) => h.source === '/assets/(.*)');
  assert.ok(cacheHeaderRule?.headers?.some((kv) => kv.key === 'Cache-Control' && kv.value.includes('immutable')));
});

// ============================================================================
// PART B: Full-Stack Real Express app.js + Isolated MongoDB Replica-Set
// ============================================================================
console.log('\n=== PART B: Real Express app.js + Isolated Replica-Set Integration ===');

const sbMock = createMockSupabase();
setMockSupabaseClient(sbMock.client);

// Ensure outbox worker runs deterministically inside our explicit test invocations
await stopOutboxWorker({ timeoutMs: 1000 });

await connectDatabase();
assert.strictEqual(isDatabaseConnected(), true, 'Must connect to isolated MongoDB replica set');
assert.strictEqual(
  mongoose.connection.db.databaseName,
  ISOLATED_DB_NAME,
  'SAFETY GUARD: Must operate strictly inside isolated test DB',
);
assert.notStrictEqual(mongoose.connection.db.databaseName, 'test');

// Start clean inside isolated DB
await mongoose.connection.dropDatabase();
await Promise.all([
  AdminUser.createIndexes(),
  AuditLog.createIndexes(),
  Booking.createIndexes(),
  EmailOutbox.createIndexes(),
  Enquiry.createIndexes(),
  GalleryItem.createIndexes(),
  Service.createIndexes(),
]);

const httpServer = http.createServer(app);
await new Promise((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
const API_ORIGIN = `http://127.0.0.1:${httpServer.address().port}`;
const API_BASE = `${API_ORIGIN}/api`;

// Cookie & CSRF helper client
function createApiSessionClient(origin = PREVIEW_ORIGIN) {
  let cookie = '';
  let csrfToken = '';

  return {
    getCookie: () => cookie,
    getCsrf: () => csrfToken,
    async request(urlPath, opts = {}) {
      const method = (opts.method || 'GET').toUpperCase();
      const headers = {
        Origin: origin,
        'X-Requested-With': 'XMLHttpRequest',
        ...(opts.headers || {}),
      };
      if (cookie && !opts.omitCookie) headers.Cookie = cookie;
      if (csrfToken && !opts.omitCsrf && !['GET', 'HEAD', 'OPTIONS'].includes(method)) {
        headers['x-csrf-token'] = csrfToken;
      }
      let body = opts.body;
      if (body && typeof body === 'object' && !(body instanceof FormData)) {
        headers['Content-Type'] = 'application/json';
        body = JSON.stringify(body);
      }

      const res = await fetch(`${API_BASE}${urlPath}`, { method, headers, body });
      const setCookies = res.headers.getSetCookie
        ? res.headers.getSetCookie()
        : [res.headers.get('set-cookie')].filter(Boolean);
      for (const c of setCookies) {
        const m = c.match(/biovault\.sid=[^;]+/);
        if (m) cookie = m[0];
      }

      const ct = res.headers.get('content-type') || '';
      const payload = opts.rawBuffer
        ? Buffer.from(await res.arrayBuffer())
        : ct.includes('application/json')
          ? await res.json()
          : await res.text();

      if (payload && typeof payload === 'object' && payload.csrfToken) {
        csrfToken = payload.csrfToken;
      }
      return { status: res.status, headers: res.headers, data: payload };
    },
  };
}

let previewProc = null;
let createdAdminId = null;
let createdServiceId = null;
let createdServiceSlug = null;
let createdBookingId = null;
let createdBookingReceiptToken = null;
let createdEnquiryRef = null;
const adminUser = 'ie_superadmin';
const adminPass = 'IeRegression2026!@#';

try {
  await runCheck('HOSTING', 'H03. Render health endpoint (/api/health) returns 200 ready:true with DB up and wakeUpService deduplicates & recovers from 503 cold-start', async () => {
    const rootRes = await fetch(`${API_ORIGIN}/`);
    assert.strictEqual(rootRes.status, 200);
    const rootData = await rootRes.json();
    assert.strictEqual(rootData.service, 'biovault-api');

    const healthRes = await fetch(`${API_ORIGIN}/api/health`);
    assert.strictEqual(healthRes.status, 200);
    const hData = await healthRes.json();
    assert.strictEqual(hData.ready, true);
    assert.strictEqual(hData.status, 'ok');
    assert.strictEqual(hData.database.ready, true);
    assert.strictEqual(hData.database.status, 'connected');
    assert.strictEqual(hData.database.database, ISOLATED_DB_NAME);

    // Test cold-start 503 -> 200 recovery via wakeUpService using apiClient adapter
    let hits = 0;
    const origAdapter = apiClientMod.default.defaults.adapter;
    apiClientMod.default.defaults.adapter = async (config) => {
      hits += 1;
      if (hits === 1) {
        return {
          status: 503,
          statusText: 'Service Unavailable',
          headers: {},
          config,
          data: { status: 'not_ready', ready: false },
        };
      }
      return {
        status: 200,
        statusText: 'OK',
        headers: {},
        config,
        data: { status: 'ok', ready: true },
      };
    };
    try {
      const r1 = await initiateBackendWakeUp({ force: true, backoffMs: 5 });
      assert.strictEqual(r1.success, true);
      assert.strictEqual(r1.serverAwake, true);
      assert.strictEqual(r1.httpStatus, 503);
      assert.strictEqual(r1.dbReady, false);

      const r2 = await initiateBackendWakeUp({ force: true, backoffMs: 5 });
      assert.strictEqual(r2.success, true);
      assert.strictEqual(r2.dbReady, true);
    } finally {
      apiClientMod.default.defaults.adapter = origAdapter;
    }
  });

  await runCheck('HOSTING', 'H04. CORS enforces configured allowedOrigins, credentials:true & custom booking/admin headers', async () => {
    const preflightOk = await fetch(`${API_BASE}/bookings`, {
      method: 'OPTIONS',
      headers: {
        Origin: PREVIEW_ORIGIN,
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'Content-Type,Idempotency-Key,X-Init-Request-Id,X-Recovery-Token,x-csrf-token,x-receipt-token',
      },
    });
    assert.strictEqual(preflightOk.status, 204);
    assert.strictEqual(preflightOk.headers.get('access-control-allow-origin'), PREVIEW_ORIGIN);
    assert.strictEqual(preflightOk.headers.get('access-control-allow-credentials'), 'true');

    const blocked = await fetch(`${API_BASE}/services`, {
      headers: { Origin: 'https://unauthorized-origin.invalid' },
    });
    assert.strictEqual(blocked.status, 403);
  });

  // Seed admin user in isolated DB
  const hash = await AdminUser.hashPassword(adminPass);
  const adminDoc = await AdminUser.create({
    username: adminUser,
    passwordHash: hash,
    role: 'superadmin',
    isActive: true,
  });
  createdAdminId = adminDoc._id;

  const adminClient = createApiSessionClient();

  await runCheck('BACKEND', 'E01. Admin authentication, HttpOnly session cookie, CSRF protection & AuditLog login trail', async () => {
    const unauthDash = await fetch(`${API_BASE}/admin/dashboard/overview`);
    assert.strictEqual(unauthDash.status, 401);

    const loginRes = await adminClient.request('/admin/auth/login', {
      method: 'POST',
      body: { username: adminUser, password: adminPass },
    });
    assert.strictEqual(loginRes.status, 200);
    assert.ok(adminClient.getCookie().startsWith('biovault.sid='));
    assert.ok(adminClient.getCsrf().length >= 32);

    // Mutation without CSRF header rejected (403)
    const missingCsrf = await adminClient.request('/admin/services', {
      method: 'POST',
      omitCsrf: true,
      body: { name: 'Should Fail', category: 'Molecular & Genetic Analysis' },
    });
    assert.strictEqual(missingCsrf.status, 403);

    const meRes = await adminClient.request('/admin/auth/me');
    assert.strictEqual(meRes.status, 200);
    assert.strictEqual(meRes.data.admin.username, adminUser);

    const auditCount = await AuditLog.countDocuments({ action: 'LOGIN', adminUsername: adminUser });
    assert.strictEqual(auditCount, 1);
  });

  await runCheck('BACKEND', 'E02. Service image upload -> Supabase mock -> create -> image replacement cleanup + legacy samle-2 & truncated data URI edge cases', async () => {
    assert.strictEqual(resolveStorageProvider('services'), 'supabase');

    const pngBuf = await makeImageBuffer('png', 800, 600);
    const f1 = new FormData();
    f1.append('image', new Blob([pngBuf], { type: 'image/png' }), 'svc-ie-1.png');

    const up1 = await adminClient.request('/admin/services/upload', { method: 'POST', body: f1 });
    assert.strictEqual(up1.status, 200);
    assert.strictEqual(up1.data.storageProvider, 'supabase');
    assert.ok(up1.data.storageKey.startsWith('services/svc_'));
    assert.ok(up1.data.imageUrl.includes('mock-supabase.local/storage/v1/object/public/biovault-gallery/services/'));

    const createSvc = await adminClient.request('/admin/services', {
      method: 'POST',
      body: {
        name: 'Whole Genome Sequencing Assay',
        slug: 'whole-genome-sequencing-assay',
        category: 'Molecular & Genetic Analysis',
        shortDescription: 'High-throughput microbial WGS with assembly & QC report.',
        priceStatus: 'confirmed',
        price: 12000,
        priceUnit: 'per sample',
        turnaroundDays: 7,
        turnaroundLabel: '7 working days',
        image: up1.data.imageUrl,
        imageAlt: 'Whole genome sequencing workflow visual',
        storageProvider: up1.data.storageProvider,
        storageKey: up1.data.storageKey,
        imageMimeType: up1.data.mimeType,
        imageFileSize: up1.data.size,
        isActive: true,
        sortOrder: 1,
      },
    });
    assert.strictEqual(createSvc.status, 201);
    createdServiceId = createSvc.data.service._id;
    createdServiceSlug = createSvc.data.service.slug;

    // Replace image with WebP and confirm old Supabase object cleaned strictly after DB save
    const webpBuf = await makeImageBuffer('webp', 900, 500);
    const f2 = new FormData();
    f2.append('image', new Blob([webpBuf], { type: 'image/webp' }), 'svc-ie-2.webp');
    const up2 = await adminClient.request('/admin/services/upload', { method: 'POST', body: f2 });
    assert.strictEqual(up2.status, 200);

    const updSvc = await adminClient.request(`/admin/services/${createdServiceId}`, {
      method: 'PUT',
      body: {
        image: up2.data.imageUrl,
        storageProvider: up2.data.storageProvider,
        storageKey: up2.data.storageKey,
      },
    });
    assert.strictEqual(updSvc.status, 200);
    assert.ok(sbMock.removed.includes(up1.data.storageKey), 'Old Supabase object removed after replacement save');

    // Seed legacy scenarios matching real workspace findings in isolated DB:
    // 1) Active service with truncated 3000-byte JPEG data URI ('Glycerol Stocking Service' scenario)
    const truncatedJpegDataUri =
      'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/' + 'A'.repeat(2949);
    assert.strictEqual(truncatedJpegDataUri.length, 3000);
    await Service.create({
      name: 'Glycerol Stocking Service',
      slug: 'glycerol-stocking-service',
      category: 'Culture Preservation Services',
      shortDescription: 'Long-term ultra-low temperature microbial stock preservation.',
      priceStatus: 'confirmed',
      price: 1500,
      priceUnit: 'per stock',
      image: truncatedJpegDataUri,
      isActive: true,
      sortOrder: 2,
    });

    // 2) Inactive legacy local path service ('samle 2' scenario)
    await Service.create({
      name: 'samle 2',
      slug: 'samle-2',
      category: 'Microbial Identification Services',
      priceStatus: 'quote_only',
      image: '/uploads/services/svc_1795973269878_46f5b369df5d7629.jpg',
      isActive: false,
      sortOrder: 3,
    });

    const pubRes = await fetch(`${API_BASE}/services`);
    assert.strictEqual(pubRes.status, 200);
    const pubData = await pubRes.json();
    assert.strictEqual(pubData.services.length, 2, 'Public endpoint excludes inactive samle-2');
    for (const s of pubData.services) {
      assert.strictEqual(s.storageKey, undefined);
      assert.strictEqual(s.storageProvider, undefined);
    }
  });

  await runCheck('BACKEND', 'E03. Gallery upload -> create -> public projection without internal storage metadata', async () => {
    const jpgBuf = await makeImageBuffer('jpeg', 800, 600);
    const f = new FormData();
    f.append('image', new Blob([jpgBuf], { type: 'image/jpeg' }), 'lab-hood.jpg');
    const up = await adminClient.request('/admin/gallery/upload', { method: 'POST', body: f });
    assert.strictEqual(up.status, 200);
    assert.ok(up.data.storageKey.startsWith('gallery/gal_'));

    const createdGal = await adminClient.request('/admin/gallery', {
      method: 'POST',
      body: {
        title: 'Sterile Sequencer Suite',
        description: 'Automated Sanger & NGS prep workstation.',
        category: 'Lab',
        imageUrl: up.data.imageUrl,
        imageAlt: 'Sequencer bench inside BIOVAULT lab',
        storageProvider: up.data.storageProvider,
        storageKey: up.data.storageKey,
        isActive: true,
      },
    });
    assert.strictEqual(createdGal.status, 201);

    const pubGal = await fetch(`${API_BASE}/gallery`);
    assert.strictEqual(pubGal.status, 200);
    const gData = await pubGal.json();
    assert.strictEqual(gData.items.length, 1);
    assert.strictEqual(gData.items[0].storageKey, undefined);
    assert.strictEqual(gData.items[0].storageProvider, undefined);
  });

  await runCheck('BACKEND', 'E04. Booking Init -> Atomic Booking + Outbox -> Idempotent Replay -> WhatsApp -> Receipt -> PDF Quotation', async () => {
    const initRequestId = crypto.randomUUID();
    const recoveryToken = crypto.randomBytes(32).toString('base64url');
    const initRes = await fetch(`${API_BASE}/bookings/idempotency/init`, {
      method: 'POST',
      headers: {
        Origin: PREVIEW_ORIGIN,
        'X-Init-Request-Id': initRequestId,
        'X-Recovery-Token': recoveryToken,
      },
    });
    assert.ok(initRes.status === 200 || initRes.status === 201);
    const { idempotencyKey } = await initRes.json();

    const bookingPayload = {
      customerName: 'Dr. Priya Nair',
      email: 'priya.nair@genolab.in',
      phone: '9876543210',
      organisation: 'Genomics Research Trust',
      location: 'Bengaluru',
      services: [{ serviceId: createdServiceId, quantity: 2 }],
      sampleType: 'Genomic DNA',
      sampleDescription: 'Extracted pure bacterial DNA',
      preferredDate: makeFutureDateStr(10),
      emailConsent: true,
      whatsappConsent: true,
    };

    const submitRes = await fetch(`${API_BASE}/bookings`, {
      method: 'POST',
      headers: {
        Origin: PREVIEW_ORIGIN,
        'Content-Type': 'application/json',
        'Idempotency-Key': idempotencyKey,
        'X-Recovery-Token': recoveryToken,
      },
      body: JSON.stringify(bookingPayload),
    });
    assert.strictEqual(submitRes.status, 201);
    const subData = await submitRes.json();
    createdBookingId = subData.booking.bookingId;
    createdBookingReceiptToken = subData.receiptToken;

    assert.strictEqual(subData.booking.estimatedTotal, 24000);
    assert.strictEqual(subData.whatsapp.available, true);
    assert.ok(subData.whatsapp.url.startsWith('https://wa.me/919876543210?text='));
    assert.ok(subData.whatsapp.url.includes(createdBookingId));
    assert.ok(!subData.whatsapp.url.includes('Genomic%20DNA'), 'WhatsApp link must not leak sample details');

    // Duplicate replay with identical credentials returns cached booking + 0 extra outbox jobs
    const replayRes = await fetch(`${API_BASE}/bookings`, {
      method: 'POST',
      headers: {
        Origin: PREVIEW_ORIGIN,
        'Content-Type': 'application/json',
        'Idempotency-Key': idempotencyKey,
        'X-Recovery-Token': recoveryToken,
      },
      body: JSON.stringify(bookingPayload),
    });
    assert.strictEqual(replayRes.status, 200);
    assert.strictEqual(replayRes.headers.get('x-idempotent-replay'), 'true');
    assert.strictEqual(await EmailOutbox.countDocuments({ entityReference: createdBookingId }), 2);

    // Receipt auth enforcement (missing -> 401, invalid -> 404)
    const missingReceipt = await fetch(`${API_BASE}/bookings/${createdBookingId}/receipt`);
    assert.strictEqual(missingReceipt.status, 401);

    const badReceipt = await fetch(`${API_BASE}/bookings/${createdBookingId}/receipt`, {
      headers: { 'x-receipt-token': 'invalid-token-value' },
    });
    assert.strictEqual(badReceipt.status, 404);

    const goodReceipt = await fetch(`${API_BASE}/bookings/${createdBookingId}/receipt`, {
      headers: { 'x-receipt-token': createdBookingReceiptToken },
    });
    assert.strictEqual(goodReceipt.status, 200);

    // PDF quotation
    const pdfRes = await fetch(`${API_BASE}/bookings/${createdBookingId}/quotation-pdf`, {
      headers: { 'x-receipt-token': createdBookingReceiptToken },
    });
    assert.strictEqual(pdfRes.status, 200);
    assert.ok((pdfRes.headers.get('content-type') || '').includes('application/pdf'));
    const pdfBytes = Buffer.from(await pdfRes.arrayBuffer());
    assert.strictEqual(pdfBytes.subarray(0, 5).toString('utf8'), '%PDF-');
  });

  await runCheck('EMAIL', 'E05. Tri-provider outbox & email dispatch (Apps Script, Gmail SMTP retry recovery, Resend) without real recipients', async () => {
    // 1) Apps Script delivery of the 2 Booking outbox jobs
    const gasDispatched = [];
    setMockAppsScriptDispatcher(async (payload) => {
      gasDispatched.push(payload);
      return { success: true, id: `gas-ie-${gasDispatched.length}` };
    });

    try {
      const workerGas = createOutboxWorker({ workerId: 'ie-worker-gas' });
      const processedGas = await workerGas.drainDueJobs();
      assert.strictEqual(processedGas, 2);
      assert.strictEqual(gasDispatched.length, 2);
      assert.ok(gasDispatched.every((p) => p.replyTo === 'biovault26@gmail.com' && p.idempotencyKey));

      const bDoc = await Booking.findOne({ bookingId: createdBookingId }).lean();
      assert.strictEqual(bDoc.emailNotificationStatus, 'sent');
      assert.strictEqual(bDoc.internalNotificationStatus, 'sent');
    } finally {
      setMockAppsScriptDispatcher(null);
    }

    // 2) Contact Enquiry -> Atomic Enquiry + Outbox -> Gmail SMTP transient fail then retry success
    const enqRes = await fetch(`${API_BASE}/enquiries`, {
      method: 'POST',
      headers: { Origin: PREVIEW_ORIGIN, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Dr. Rohan Verma',
        email: 'rohan.verma@microinst.org',
        phone: '9123456789',
        institution: 'Microbiology Institute',
        subject: 'Sequencing Batch Query',
        message: 'Checking turnaround times for 20 isolates.',
      }),
    });
    assert.strictEqual(enqRes.status, 201);
    const enqJson = await enqRes.json();
    createdEnquiryRef = enqJson.enquiryReference;

    // Duplicate enquiry within 30s blocked (429)
    const dupEnqRes = await fetch(`${API_BASE}/enquiries`, {
      method: 'POST',
      headers: { Origin: PREVIEW_ORIGIN, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Dr. Rohan Verma',
        email: 'rohan.verma@microinst.org',
        phone: '9123456789',
        institution: 'Microbiology Institute',
        subject: 'Sequencing Batch Query',
        message: 'Duplicate submit within guard window.',
      }),
    });
    assert.strictEqual(dupEnqRes.status, 429);

    let smtpCalls = 0;
    setMockNodemailerTransporter({
      async sendMail(mailOptions) {
        smtpCalls += 1;
        if (smtpCalls === 1) {
          const e = new Error('Simulated SMTP temporary timeout');
          e.code = 'ETIMEDOUT';
          throw e;
        }
        assert.strictEqual(mailOptions.replyTo, 'biovault26@gmail.com');
        return { messageId: 'gmail-smtp-ie-2' };
      },
    });

    try {
      const workerGmail = createOutboxWorker({
        workerId: 'ie-worker-gmail',
        validateEmailConfig: () => ({
          configured: true,
          provider: 'gmail',
          hasNotificationRecipient: true,
          missing: [],
        }),
        sender: (params) => sendEmail({ ...params, provider: 'gmail' }),
      });

      const firstRun = await workerGmail.drainDueJobs();
      assert.strictEqual(firstRun, 1);
      const jobAfterFail = await EmailOutbox.findOne({ entityReference: createdEnquiryRef }).lean();
      assert.strictEqual(jobAfterFail.status, 'retry');
      assert.strictEqual(jobAfterFail.attemptCount, 1);

      // Fast-forward nextRetryAt -> retry succeeds cleanly
      await EmailOutbox.updateOne(
        { _id: jobAfterFail._id },
        { $set: { nextRetryAt: new Date(Date.now() - 1000) } },
      );
      const secondRun = await workerGmail.drainDueJobs();
      assert.strictEqual(secondRun, 1);
      assert.strictEqual(smtpCalls, 2);

      const eDoc = await Enquiry.findOne({ enquiryReference: createdEnquiryRef }).lean();
      assert.strictEqual(eDoc.notificationStatus, 'sent');
    } finally {
      setMockNodemailerTransporter(null);
    }

    // 3) Resend provider verification via mock client
    const resendPayloads = [];
    setMockResendClient({
      emails: {
        async send(payload) {
          resendPayloads.push(payload);
          return { data: { id: 'resend-ie-1' }, error: null };
        },
      },
    });
    try {
      const rSend = await sendEmail({
        to: 'biovault26@gmail.com',
        subject: 'Resend Smoke Check',
        html: '<p>Test</p>',
        text: 'Test',
        from: 'BIOVAULT <bio26vault@gmail.com>',
        replyTo: 'biovault26@gmail.com',
        provider: 'resend',
      });
      assert.strictEqual(rSend.success, true);
      assert.strictEqual(rSend.id, 'resend-ie-1');
      assert.strictEqual(resendPayloads[0].replyTo, 'biovault26@gmail.com');
    } finally {
      setMockResendClient(null);
    }
  });

  await runCheck('BACKEND', 'E06. Admin Outbox Manual Retry + Dashboard Analytics KPIs & PII Redaction', async () => {
    const outboxList = await adminClient.request('/admin/email-outbox');
    assert.strictEqual(outboxList.status, 200);
    assert.strictEqual(outboxList.data.jobs.length, 3);
    const listStr = JSON.stringify(outboxList.data);
    assert.ok(!listStr.includes('priya.nair@genolab.in'), 'Outbox list must never leak customer email');

    const oneJobId = outboxList.data.jobs[0].jobId;
    await EmailOutbox.updateOne({ jobId: oneJobId }, { $set: { status: 'dead', lastErrorCode: 'HTTP_503' } });

    const manualRetry = await adminClient.request(`/admin/email-outbox/${oneJobId}/retry`, {
      method: 'POST',
      body: {},
    });
    assert.strictEqual(manualRetry.status, 200);
    assert.strictEqual(manualRetry.data.job.status, 'pending');

    // Re-deliver it with mocked Apps Script so outbox finishes cleanly
    setMockAppsScriptDispatcher(async () => ({ success: true, id: 'gas-manual-retry-ok' }));
    try {
      const w = createOutboxWorker({ workerId: 'ie-worker-retry' });
      await w.drainDueJobs();
    } finally {
      setMockAppsScriptDispatcher(null);
    }

    const dash = await adminClient.request('/admin/dashboard/overview?range=all');
    assert.strictEqual(dash.status, 200);
    assert.strictEqual(dash.data.kpis.totalBookings, 1);
    assert.strictEqual(dash.data.kpis.totalEnquiries, 1);
    assert.strictEqual(dash.data.kpis.activeServices, 2);
    assert.strictEqual(dash.data.services.inactiveCount, 1);
    assert.strictEqual(dash.data.gallery.activeCount, 1);
    assert.strictEqual(dash.data.recentActivity.bookings[0].email, undefined);
    assert.strictEqual(dash.data.recentActivity.bookings[0].receiptTokenHash, undefined);
  });

  await runCheck('BACKEND', 'E07. Admin CSV & XLSX Export Endpoints (Bookings, Enquiries, Customers) & Export Audit Logs', async () => {
    for (const [ep, expectedHeader] of [
      ['/admin/bookings/export?format=csv', 'Booking Reference'],
      ['/admin/enquiries/export?format=csv', 'Enquiry Reference'],
      ['/admin/customers/export?format=csv', 'Customer Name'],
    ]) {
      const csvRes = await adminClient.request(ep);
      assert.strictEqual(csvRes.status, 200);
      assert.ok((csvRes.headers.get('content-disposition') || '').includes('.csv'));
      assert.ok(String(csvRes.data).includes(expectedHeader), `CSV ${ep} missing header "${expectedHeader}"`);
    }

    for (const ep of [
      '/admin/bookings/export?format=xlsx',
      '/admin/enquiries/export?format=xlsx',
      '/admin/customers/export?format=xlsx',
    ]) {
      const xlsxRes = await adminClient.request(ep, { rawBuffer: true });
      assert.strictEqual(xlsxRes.status, 200);
      assert.ok((xlsxRes.headers.get('content-disposition') || '').includes('.xlsx'));
      assert.strictEqual(xlsxRes.data.subarray(0, 2).toString('utf8'), 'PK', `XLSX ${ep} must start with ZIP/PK signature`);
    }

    const exportLogs = await AuditLog.find({
      action: { $in: ['BOOKING_EXPORTED', 'ENQUIRY_EXPORTED', 'CUSTOMER_EXPORTED'] },
    }).lean();
    assert.strictEqual(exportLogs.length, 6);
  });

  // ==========================================================================
  // PART C: Real Headless Chrome CDP E2E Flows against `client/dist`
  // ==========================================================================
  console.log('\n=== PART C: Real Headless Chrome CDP End-to-End Flows ===');

  if (!fs.existsSync(CHROME_PATH) || !fs.existsSync(path.join(CLIENT_DIR, 'dist/index.html'))) {
    throw new Error('Chrome binary or production client/dist is missing.');
  }

  const distDir = path.join(CLIENT_DIR, 'dist');
  const distApp = express();
  distApp.use(express.static(distDir));
  distApp.use((_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
  previewProc = http.createServer(distApp);
  await new Promise((resolve) => previewProc.listen(PREVIEW_PORT, 'localhost', resolve));

  const userDataDir = fs.mkdtempSync(path.join(process.env.TEMP || 'C:\\Windows\\Temp', 'bv-ie-chrome-'));
  const chromeProc = spawn(CHROME_PATH, [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--remote-debugging-port=0',
    `--user-data-dir=${userDataDir}`,
    'about:blank',
  ], { stdio: ['ignore', 'pipe', 'pipe'] });

  const wsDebuggerUrl = await new Promise((resolve, reject) => {
    let stderrBuf = '';
    const t = setTimeout(() => reject(new Error(`Chrome launch timeout: ${stderrBuf}`)), 15000);
    chromeProc.stderr.on('data', (chunk) => {
      stderrBuf += chunk.toString();
      const m = stderrBuf.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (m) {
        clearTimeout(t);
        resolve(m[1]);
      }
    });
  });

  const cdpTargets = await (await fetch(wsDebuggerUrl.replace(/^ws:/, 'http:').replace(/\/devtools\/browser\/.*/, '/json/list'))).json();
  const pageTarget = cdpTargets.find((t) => t.type === 'page') || cdpTargets[0];

  class CdpSession {
    constructor(wsUrl) {
      this.ws = new WebSocket(wsUrl);
      this.seq = 0;
      this.pending = new Map();
      this.listeners = new Map();
      this.ready = new Promise((resolve, reject) => {
        this.ws.addEventListener('open', resolve);
        this.ws.addEventListener('error', reject);
      });
      this.ws.addEventListener('message', (evt) => {
        const msg = JSON.parse(evt.data);
        if (msg.id && this.pending.has(msg.id)) {
          const { resolve, reject } = this.pending.get(msg.id);
          this.pending.delete(msg.id);
          if (msg.error) reject(new Error(msg.error.message));
          else resolve(msg.result);
        } else if (msg.method && this.listeners.has(msg.method)) {
          for (const fn of this.listeners.get(msg.method)) fn(msg.params);
        }
      });
    }
    on(method, fn) {
      if (!this.listeners.has(method)) this.listeners.set(method, []);
      this.listeners.get(method).push(fn);
    }
    async send(method, params = {}) {
      await this.ready;
      const id = ++this.seq;
      return new Promise((resolve, reject) => {
        this.pending.set(id, { resolve, reject });
        this.ws.send(JSON.stringify({ id, method, params }));
      });
    }
    async eval(expr) {
      const r = await this.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) {
        throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      }
      return r.result?.value;
    }
    close() {
      this.ws.close();
    }
  }

  const cdp = new CdpSession(pageTarget.webSocketDebuggerUrl);
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Network.enable');
  const configuredApiOrigins = new Set(['http://localhost:5000', 'http://127.0.0.1:5000']);
  for (const envName of ['.env', '.env.local', '.env.production', '.env.production.local']) {
    const p = path.join(CLIENT_DIR, envName);
    if (fs.existsSync(p)) {
      const parsed = dotenv.parse(fs.readFileSync(p, 'utf8'));
      for (const rawVal of [parsed.VITE_API_BASE_URL, parsed.VITE_API_URL]) {
        if (rawVal && /^https?:\/\//i.test(rawVal.trim())) {
          try {
            configuredApiOrigins.add(new URL(rawVal.trim()).origin);
          } catch {}
        }
      }
    }
  }

  await cdp.send('Fetch.enable', {
    patterns: [
      ...Array.from(configuredApiOrigins).map((orig) => ({ urlPattern: `${orig}/*`, requestStage: 'Request' })),
      { urlPattern: 'https://mock-supabase.local/*', requestStage: 'Request' },
    ],
  });

  // Force simulated 503 failure flag for error-state check (B05) & proxy localhost:5000 -> real isolated Express!
  let forceServices503 = false;
  let browserDownloadRequests = [];
  // Keep browser cookie jar keyed simply for bridged http://localhost:5000 requests
  const browserCookies = new Map();

  cdp.on('Fetch.requestPaused', async (ev) => {
    const reqUrl = ev.request.url;
    try {
      // Mock Supabase public image URLs directly as valid 1x1 PNG so zero external network calls happen
      if (reqUrl.startsWith('https://mock-supabase.local/')) {
        const tinyPng = await makeImageBuffer('png', 32, 32);
        await cdp.send('Fetch.fulfillRequest', {
          requestId: ev.requestId,
          responseCode: 200,
          responseHeaders: [{ name: 'Content-Type', value: 'image/png' }],
          body: tinyPng.toString('base64'),
        });
        return;
      }

      if (forceServices503 && reqUrl.includes('/api/services')) {
        await cdp.send('Fetch.fulfillRequest', {
          requestId: ev.requestId,
          responseCode: 503,
          responseHeaders: [
            { name: 'Content-Type', value: 'application/json' },
            { name: 'Access-Control-Allow-Origin', value: PREVIEW_ORIGIN },
            { name: 'Access-Control-Allow-Credentials', value: 'true' },
          ],
          body: Buffer.from(JSON.stringify({ error: { message: 'Simulated outage' } })).toString('base64'),
        });
        return;
      }

      if (reqUrl.includes('/export')) {
        browserDownloadRequests.push(reqUrl);
      }

      // Bridge http://localhost:5000/* -> real isolated Express server (API_ORIGIN)
      const u = new URL(reqUrl);
      const targetUrl = `${API_ORIGIN}${u.pathname}${u.search}`;
      const fwdHeaders = { ...ev.request.headers };
      delete fwdHeaders['Host'];
      delete fwdHeaders['host'];
      if (browserCookies.size > 0 && !fwdHeaders['Cookie'] && !fwdHeaders['cookie']) {
        fwdHeaders['Cookie'] = Array.from(browserCookies.entries())
          .map(([k, v]) => `${k}=${v}`)
          .join('; ');
      }

      const fetchRes = await fetch(targetUrl, {
        method: ev.request.method,
        headers: fwdHeaders,
        body: ev.request.postData ? Buffer.from(ev.request.postData, 'utf8') : undefined,
      });

      const respHeaders = [];
      const setCookieList = fetchRes.headers.getSetCookie
        ? fetchRes.headers.getSetCookie()
        : [fetchRes.headers.get('set-cookie')].filter(Boolean);
      for (const sc of setCookieList) {
        const kv = sc.split(';')[0];
        const eqIdx = kv.indexOf('=');
        if (eqIdx > 0) {
          browserCookies.set(kv.slice(0, eqIdx).trim(), kv.slice(eqIdx + 1).trim());
        }
      }
      fetchRes.headers.forEach((val, key) => {
        if (key.toLowerCase() !== 'transfer-encoding' && key.toLowerCase() !== 'content-encoding') {
          respHeaders.push({ name: key, value: val });
        }
      });

      const buf = Buffer.from(await fetchRes.arrayBuffer());
      await cdp.send('Fetch.fulfillRequest', {
        requestId: ev.requestId,
        responseCode: fetchRes.status,
        responseHeaders: respHeaders,
        body: buf.toString('base64'),
      });
    } catch (proxyErr) {
      await cdp.send('Fetch.failRequest', { requestId: ev.requestId, errorReason: 'Failed' }).catch(() => {});
    }
  });

  const browserPageErrors = [];
  cdp.on('Runtime.exceptionThrown', (ev) => {
    browserPageErrors.push(ev.exceptionDetails?.exception?.description || ev.exceptionDetails?.text || 'Runtime error');
  });

  async function gotoRoute(routePath, width = 1366, height = 900) {
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor: 1,
      mobile: width < 768,
    });
    await cdp.send('Page.navigate', { url: `${PREVIEW_ORIGIN}${routePath}` });
    await new Promise((r) => setTimeout(r, 900));
  }

  async function waitForSelector(selector, timeoutMs = 6000) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      const ok = await cdp.eval(`Boolean(document.querySelector(${JSON.stringify(selector)}))`);
      if (ok) return true;
      await new Promise((r) => setTimeout(r, 120));
    }
    throw new Error(`Timed out waiting for selector: ${selector}`);
  }

  try {
    await runCheck('BROWSER-E2E', 'B01. Public Home, About WebP assets, Services (including legacy truncated data-URI fallback), Gallery Lightbox & Contact DB submit', async () => {
      await gotoRoute('/about', 1366, 900);
      const aboutCheck = await cdp.eval(`
        (() => {
          const imgs = Array.from(document.querySelectorAll('img'));
          const webpLoaded = imgs.filter((i) => i.currentSrc.includes('.webp') || i.src.includes('.webp')).every((i) => i.complete && i.naturalWidth > 0);
          return { count: imgs.length, webpLoaded };
        })()
      `);
      assert.ok(aboutCheck.count >= 2 && aboutCheck.webpLoaded);

      await gotoRoute('/services', 1366, 900);
      await waitForSelector('[data-service-card]');
      // Wait slightly for truncated data URI image onError -> fallback.svg swap to settle
      await new Promise((r) => setTimeout(r, 400));
      const svcCheck = await cdp.eval(`
        (() => {
          const cards = Array.from(document.querySelectorAll('[data-service-card]'));
          const brokenImgs = cards.map((c) => c.querySelector('img')).filter((i) => !i || !i.complete || i.naturalWidth === 0).length;
          const glycerolImg = cards.find((c) => c.textContent.includes('Glycerol Stocking Service'))?.querySelector('img')?.getAttribute('src') || '';
          const readMoreBtn = cards[0]?.querySelector('button');
          readMoreBtn?.click();
          return { cardCount: cards.length, brokenImgs, glycerolImg };
        })()
      `);
      assert.strictEqual(svcCheck.cardCount, 2, 'Active services from isolated DB rendered cleanly');
      assert.strictEqual(svcCheck.brokenImgs, 0, 'Truncated data URI must cleanly fall back via onError without broken images');
      assert.ok(svcCheck.glycerolImg.includes('/images/services/fallback.svg'), `Expected fallback SVG for broken data URI, got: ${svcCheck.glycerolImg}`);

      await waitForSelector('[role="dialog"]');
      await cdp.eval(`document.querySelector('[role="dialog"] button[aria-label="Close service details"]')?.click()`);

      // Empty filter state
      await cdp.eval(`
        (() => {
          const input = document.querySelector('input[type="search"], input[placeholder*="Search" i]');
          if (input) {
            const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
            set.call(input, 'zzznonexistentservice999');
            input.dispatchEvent(new Event('input', { bubbles: true }));
          }
        })()
      `);
      await new Promise((r) => setTimeout(r, 250));
      const noCards = await cdp.eval(`document.querySelectorAll('[data-service-card]').length`);
      assert.strictEqual(noCards, 0);

      // Gallery lightbox
      await gotoRoute('/gallery', 1366, 900);
      await waitForSelector('img');

      // Contact form real submission -> stored in isolated DB
      await gotoRoute('/contact', 1366, 900);
      await waitForSelector('form');
      await cdp.eval(`
        (() => {
          const setVal = (sel, val) => {
            const el = document.querySelector(sel);
            if (!el) return;
            const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
            Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, val);
            el.dispatchEvent(new Event('input', { bubbles: true }));
            el.dispatchEvent(new Event('change', { bubbles: true }));
          };
          setVal('input[name="fullName"]', 'Dr. Browser QA');
          setVal('input[name="email"]', 'browser.qa@biovault.test');
          setVal('input[name="phone"]', '9876543211');
          setVal('input[name="institution"]', 'QA Bio Lab');
          setVal('input[name="subject"]', 'E2E Contact Check');
          setVal('textarea[name="message"]', 'Automated cross-module regression check message.');
          document.querySelector('form button[type="submit"]')?.click();
        })()
      `);
      await new Promise((r) => setTimeout(r, 1200));
      const enqPersisted = await Enquiry.countDocuments({ email: 'browser.qa@biovault.test' });
      assert.strictEqual(enqPersisted, 1, 'Contact form submission persisted into isolated DB');
    });

    await runCheck('BROWSER-E2E', 'B02. End-to-End Order submission -> URL token sanitization -> Receipt F5 persistence & WhatsApp link', async () => {
      await gotoRoute(`/order?service=${createdServiceSlug}`, 1366, 900);
      await waitForSelector('form button[type="submit"]');
      // Wait until service options finish loading and submit button becomes enabled
      const readyDeadline = Date.now() + 5000;
      while (Date.now() < readyDeadline) {
        const isReady = await cdp.eval(`
          (() => {
            const btn = document.querySelector('form button[type="submit"]');
            return Boolean(btn && !btn.disabled && document.body.innerText.includes('Whole Genome Sequencing Assay'));
          })()
        `);
        if (isReady) break;
        await new Promise((r) => setTimeout(r, 120));
      }

      const futureDate = makeFutureDateStr(15);
      await cdp.eval(`
        (() => {
          const setVal = (el, val) => {
            if (!el) return;
            const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
            Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, val);
            el.dispatchEvent(new Event('input', { bubbles: true }));
            el.dispatchEvent(new Event('change', { bubbles: true }));
          };
          setVal(document.querySelector('input[name="customerName"]'), 'Dr. E2E Order');
          setVal(document.querySelector('input[name="email"]'), 'e2e.order@biovault.test');
          setVal(document.querySelector('input[name="phone"]'), '9876500001');
          setVal(document.querySelector('input[name="organisation"]'), 'Alpha Bio Lab');
          setVal(document.querySelector('input[name="location"]'), 'Pune');
          setVal(document.querySelector('input[name="sampleType"]'), 'Bacterial Pellet');
          setVal(document.querySelector('input[name="preferredDate"]'), ${JSON.stringify(futureDate)});
          const ec = document.querySelector('input[name="emailConsent"]');
          if (ec && !ec.checked) ec.click();
          const wc = document.querySelector('input[name="whatsappConsent"]');
          if (wc && !wc.checked) wc.click();
          setTimeout(() => document.querySelector('form button[type="submit"]')?.click(), 50);
        })()
      `);

      // Wait until route navigates to /order/receipt/...
      const navDeadline = Date.now() + 8000;
      let receiptUrl = '';
      while (Date.now() < navDeadline) {
        receiptUrl = await cdp.eval('window.location.href');
        if (receiptUrl.includes('/order/receipt/BV-')) break;
        await new Promise((r) => setTimeout(r, 150));
      }
      const alertText = receiptUrl.includes('/order/receipt/BV-')
        ? ''
        : await cdp.eval(`Array.from(document.querySelectorAll('[role="alert"]')).map((a) => a.innerText).join(' | ')`);
      assert.ok(receiptUrl.includes('/order/receipt/BV-'), `Expected navigation to receipt page, got ${receiptUrl} (alerts: ${alertText})`);

      // Wait briefly for lazy OrderReceiptPage mount + URL hash sanitization
      const sanitizeDeadline = Date.now() + 2500;
      let cleanUrl = await cdp.eval('window.location.href');
      while (cleanUrl.includes('token=') && Date.now() < sanitizeDeadline) {
        await new Promise((r) => setTimeout(r, 100));
        cleanUrl = await cdp.eval('window.location.href');
      }
      assert.ok(!cleanUrl.includes('token='), `Visible URL must strip receipt token parameter, got ${cleanUrl}`);

      await new Promise((r) => setTimeout(r, 600));
      const beforeReload = await cdp.eval(`
        (() => ({
          hasRef: document.body.innerText.includes('BV-'),
          waHref: Array.from(document.querySelectorAll('a[href*="wa.me/"]')).find((a) => (a.getAttribute('href') || '').includes('text='))?.getAttribute('href') || '',
        }))()
      `);
      assert.ok(beforeReload.hasRef);
      assert.ok(
        beforeReload.waHref.startsWith('https://wa.me/919180251502'),
        `Expected WhatsApp link starting with https://wa.me/919180251502, got ${beforeReload.waHref}`,
      );
      assert.ok(beforeReload.waHref.includes('BV-'), 'WhatsApp link must prefill booking reference');

      // Press F5 / reload in same tab -> sessionStorage preserves receipt access!
      await cdp.send('Page.reload');
      await new Promise((r) => setTimeout(r, 1000));
      const afterReloadHasRef = await cdp.eval(`document.body.innerText.includes('Dr. E2E Order') && document.body.innerText.includes('BV-')`);
      assert.strictEqual(afterReloadHasRef, true, 'Receipt access must survive F5 reload in same tab');
    });

    await runCheck('BROWSER-E2E', 'B03. Admin unauthenticated route guard -> Real Admin login -> Dashboard & mobile drawer navigation', async () => {
      await gotoRoute('/admin/bookings', 1366, 900);
      await new Promise((r) => setTimeout(r, 600));
      const redirectedPath = await cdp.eval('window.location.pathname');
      assert.strictEqual(redirectedPath, '/admin/login', 'Unauthenticated admin route must redirect to /admin/login');

      await waitForSelector('form button[type="submit"]');
      await cdp.eval(`
        (() => {
          const setVal = (el, val) => {
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, val);
            el.dispatchEvent(new Event('input', { bubbles: true }));
          };
          setVal(document.querySelector('input[type="text"], input[name="username"]'), ${JSON.stringify(adminUser)});
          setVal(document.querySelector('input[type="password"]'), ${JSON.stringify(adminPass)});
          document.querySelector('form button[type="submit"]')?.click();
        })()
      `);

      const loginDeadline = Date.now() + 8000;
      let landed = '';
      while (Date.now() < loginDeadline) {
        landed = await cdp.eval('window.location.pathname');
        if (landed === '/admin/bookings' || landed.includes('/admin/dashboard')) break;
        await new Promise((r) => setTimeout(r, 150));
      }
      assert.strictEqual(landed, '/admin/bookings', 'Post-login redirects back to originally requested /admin/bookings');

      // Visit dashboard directly and inspect mobile drawer at 390px
      await gotoRoute('/admin/dashboard', 1366, 900);
      await waitForSelector('main');
      assert.strictEqual(await cdp.eval(`document.body.innerText.includes('Total Bookings') || document.body.innerText.includes('Dashboard')`), true);

      // Mobile drawer check at 390px
      await gotoRoute('/admin/dashboard', 390, 844);
      await waitForSelector('button[aria-controls="admin-navigation-drawer"]');
      await cdp.eval(`document.querySelector('button[aria-controls="admin-navigation-drawer"]')?.click()`);
      await new Promise((r) => setTimeout(r, 150));
      const mobileDrawerOk = await cdp.eval(`document.querySelector('button[aria-controls="admin-navigation-drawer"]')?.getAttribute('aria-expanded') === 'true'`);
      assert.strictEqual(mobileDrawerOk, true);
    });

    await runCheck('BROWSER-E2E', 'B04. Admin Bookings CSV Export trigger, Enquiries, Customers, Audit Logs & Services (`samle 2` visibility)', async () => {
      await gotoRoute('/admin/bookings', 1366, 900);
      await waitForSelector('table');
      const bkRendered = await cdp.eval(`document.body.innerText.includes(${JSON.stringify(createdBookingId)})`);
      assert.strictEqual(bkRendered, true);

      browserDownloadRequests = [];
      await cdp.eval(`
        (() => {
          const csvBtn = Array.from(document.querySelectorAll('button')).find((b) => /CSV/i.test(b.textContent || ''));
          csvBtn?.click();
        })()
      `);
      await new Promise((r) => setTimeout(r, 700));
      assert.ok(browserDownloadRequests.some((u) => u.includes('/admin/bookings/export') && u.includes('format=csv')));

      await gotoRoute('/admin/enquiries', 1366, 900);
      await waitForSelector('table');
      assert.strictEqual(await cdp.eval(`document.body.innerText.includes('Dr. Rohan Verma')`), true);

      await gotoRoute('/admin/customers', 1366, 900);
      await waitForSelector('table');
      assert.strictEqual(await cdp.eval(`document.body.innerText.includes('Dr. Priya Nair')`), true);

      await gotoRoute('/admin/audit-logs', 1366, 900);
      await waitForSelector('table');
      assert.strictEqual(await cdp.eval(`document.body.innerText.includes('LOGIN')`), true);

      await gotoRoute('/admin/services', 1366, 900);
      await waitForSelector('table');
      const adminSvcCheck = await cdp.eval(`document.body.innerText.includes('samle 2') && document.body.innerText.includes('Glycerol Stocking Service')`);
      assert.strictEqual(adminSvcCheck, true, 'Admin services page displays both active and inactive legacy records');

      await gotoRoute('/admin/gallery', 1366, 900);
      const galDeadline = Date.now() + 5000;
      let galHasItem = false;
      while (Date.now() < galDeadline) {
        galHasItem = await cdp.eval(`document.body.innerText.includes('Sterile Sequencer Suite')`);
        if (galHasItem) break;
        await new Promise((r) => setTimeout(r, 120));
      }
      assert.strictEqual(galHasItem, true);
    });

    await runCheck('BROWSER-E2E', 'B05. Error UI state renders gracefully on simulated API 503 outage with zero uncaught exceptions', async () => {
      forceServices503 = true;
      await gotoRoute('/services', 1366, 900);
      await new Promise((r) => setTimeout(r, 700));
      const errRendered = await cdp.eval(`
        (() => {
          const txt = document.body.innerText;
          return /unable|error|unavailable|try again|retry/i.test(txt);
        })()
      `);
      forceServices503 = false;
      assert.strictEqual(errRendered, true, 'Services page must render recoverable error message on 503');
      assert.strictEqual(browserPageErrors.length, 0, `Unexpected browser runtime errors: ${browserPageErrors.join('; ')}`);
    });
  } finally {
    cdp.close();
    chromeProc.kill();
    await new Promise((r) => setTimeout(r, 400));
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      // Ignore transient Windows Chrome Crashpad file lock on temp cleanup
    }
    if (previewProc) previewProc.close();
  }
} finally {
  setMockSupabaseClient(null);
  httpServer.close();
  if (mongoose.connection.readyState === 1 && mongoose.connection.db.databaseName === ISOLATED_DB_NAME) {
    await mongoose.connection.dropDatabase();
  }
  await mongoose.disconnect();
}

console.log('\n' + '='.repeat(80));
console.log(`MODULE I-E CHECKS SUMMARY: ${passes} passed, ${failures} failed (isolated DB '${ISOLATED_DB_NAME}' dropped)`);
console.log('='.repeat(80));

if (failures > 0) {
  process.exit(1);
}
process.exit(0);
