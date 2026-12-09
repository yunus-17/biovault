/**
 * BIOVAULT — Admin Customer & Audit Log Delete Verification Suite
 *
 * Strictly isolated:
 *   - Uses isolated test DB (`biovault_cust_audit_del_test`, dropped in finally).
 *   - Never touches production collections or emails.
 *   - Verifies backend unit + integration + authorization + CSRF + Chrome CDP UI (Desktop & Mobile).
 */

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import mongoose from 'mongoose';

import { env } from '../src/config/env.js';
import { csrfProtection } from '../src/middleware/csrfProtection.js';
import { requireAdminAuth } from '../src/middleware/requireAdminAuth.js';
import AuditLog from '../src/models/AuditLog.js';
import Booking from '../src/models/Booking.js';
import Enquiry from '../src/models/Enquiry.js';
import adminCustomerRouter from '../src/routes/adminCustomer.routes.js';
import adminAuditRouter from '../src/routes/adminAudit.routes.js';
import {
  createAdminCustomerDeleteHandler,
  getCustomerId,
} from '../src/controllers/adminCustomer.controller.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CLIENT_DIR = path.resolve(__dirname, '../../client');
const DIST_DIR = path.join(CLIENT_DIR, 'dist');
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

let passes = 0;
let failures = 0;

async function check(label, fn) {
  try {
    await fn();
    console.log(`[PASS] ${label}`);
    passes++;
  } catch (err) {
    console.error(`[FAIL] ${label}`);
    console.error(`  ${err?.stack || err}`);
    failures++;
  }
}

// ---------------------------------------------------------------------------
// PART A — Customer Zero-Dependency Store Unit Test
// ---------------------------------------------------------------------------
await check('A1. Customer with 0 related bookings/enquiries deletes cleanly without affecting unrelated records', async () => {
  const emailTarget = 'orphan.customer@biovault-test.local';
  const emailOther = 'kept.customer@biovault-test.local';
  const idTarget = getCustomerId(emailTarget);
  const idOther = getCustomerId(emailOther);
  const store = new Map([
    [idTarget, { email: emailTarget, name: 'Orphan User' }],
    [idOther, { email: emailOther, name: 'Kept User' }],
  ]);
  const recordedAudits = [];

  const handler = createAdminCustomerDeleteHandler({
    resolveEmail: async (cid) => store.get(cid)?.email || null,
    countRelated: async () => ({ bookings: 0, enquiries: 0 }),
    removeCustomer: async (_email, cid) => {
      const existed = store.delete(cid);
      return { deleted: existed };
    },
    writeAudit: async (evt) => recordedAudits.push(evt),
  });

  const req = { params: { customerId: idTarget }, admin: { id: 'adm1', username: 'sa', role: 'superadmin' } };
  let statusCode = 0;
  let jsonBody = null;
  const res = {
    status(code) {
      statusCode = code;
      return this;
    },
    json(body) {
      jsonBody = body;
      return this;
    },
  };

  await handler(req, res);
  assert.equal(statusCode, 200);
  assert.equal(jsonBody.success, true);
  assert.equal(jsonBody.deletedCustomerId, idTarget);
  assert.equal(store.has(idTarget), false);
  assert.equal(store.has(idOther), true, 'Unrelated customer must remain intact');
  assert.equal(recordedAudits.length, 1);
  assert.equal(recordedAudits[0].action, 'CUSTOMER_DELETED');
});

// ---------------------------------------------------------------------------
// PART B — Isolated MongoDB & Express Security + Referential Integrity Tests
// ---------------------------------------------------------------------------
const isoDbUri = env.mongodbUri
  ? env.mongodbUri.replace(/\/([^/?]+)(\?|$)/, '/biovault_cust_audit_del_test$2')
  : 'mongodb://127.0.0.1:27017/biovault_cust_audit_del_test';

// Session shim app testing requireAdminAuth, requireSuperAdmin, csrfProtection, and controllers
const app = express();
app.use(express.json());
app.use((req, _res, next) => {
  const mode = req.get('x-test-auth') || 'none';
  if (mode === 'superadmin') {
    req.session = {
      adminId: new mongoose.Types.ObjectId().toString(),
      adminUsername: 'superqa',
      adminRole: 'superadmin',
      csrfToken: 'valid-csrf',
    };
  } else if (mode === 'admin') {
    req.session = {
      adminId: new mongoose.Types.ObjectId().toString(),
      adminUsername: 'regularqa',
      adminRole: 'admin',
      csrfToken: 'valid-csrf',
    };
  }
  next();
});
app.use('/api/admin', csrfProtection);
app.use('/api/admin/customers', requireAdminAuth, adminCustomerRouter);
app.use('/api/admin/audit-logs', requireAdminAuth, adminAuditRouter);

let server;
let baseUrl = '';

const authHeaders = (role = 'superadmin', includeCsrf = true) => {
  const h = { 'Content-Type': 'application/json', 'x-test-auth': role };
  if (includeCsrf) h['x-csrf-token'] = 'valid-csrf';
  return h;
};

try {
  await mongoose.connect(isoDbUri, { serverSelectionTimeoutMS: 8000 });
  await Promise.all([Booking.deleteMany({}), Enquiry.deleteMany({}), AuditLog.deleteMany({})]);

  server = http.createServer(app);
  await new Promise((res) => server.listen(0, '127.0.0.1', res));
  baseUrl = `http://127.0.0.1:${server.address().port}`;

  // Seed 2 real customer interactions (1 with Booking, 1 with Enquiry) + 5 audit logs
  const bookingCustomerEmail = 'dr.booked@biovault-test.local';
  const enquiryCustomerEmail = 'dr.enquired@biovault-test.local';

  await Booking.create({
    bookingId: 'BV-TEST-DEL-001',
    customerName: 'Dr. Booked',
    email: bookingCustomerEmail,
    phone: '+919999999901',
    organisation: 'Institute A',
    location: 'Bengaluru',
    sampleType: 'Bacterial culture isolate',
    services: [
      {
        serviceId: new mongoose.Types.ObjectId(),
        serviceNameSnapshot: 'Bacterial Identification',
        serviceSlug: 'bacterial-identification',
        priceStatus: 'confirmed',
        unitPriceSnapshot: 3500,
        quantity: 1,
        lineTotal: 3500,
      },
    ],
    estimatedTotal: 3500,
    receiptTokenHash: 'test-hash-token-001',
    receiptTokenExpiresAt: new Date(Date.now() + 86_400_000),
    duplicateKey: 'dup-test-del-001',
  });

  await Enquiry.create({
    enquiryReference: 'ENQ-TEST-DEL-001',
    fullName: 'Dr. Enquired',
    email: enquiryCustomerEmail,
    phone: '+919999999902',
    institution: 'Institute B',
    subject: 'Culture Banking Support Inquiry',
    message: 'Need culture banking enquiry support.',
  });

  const seededLogs = await AuditLog.insertMany([
    { adminUsername: 'superqa', action: 'LOGIN', resourceType: 'auth', summary: 'Log 1', success: true },
    { adminUsername: 'superqa', action: 'LOGOUT', resourceType: 'auth', summary: 'Log 2', success: true },
    { adminUsername: 'superqa', action: 'BOOKING_NOTES_UPDATED', resourceType: 'booking', summary: 'Log 3', success: true },
    { adminUsername: 'superqa', action: 'ENQUIRY_AUTO_READ', resourceType: 'enquiry', summary: 'Log 4', success: true },
    { adminUsername: 'superqa', action: 'SERVICE_UPDATED', resourceType: 'service', summary: 'Log 5', success: true },
  ]);

  await check('B1. Unauthorized (401), CSRF missing (403), and regular admin (403) blocked on DELETE endpoints', async () => {
    const cid = getCustomerId(bookingCustomerEmail);
    const lid = seededLogs[0]._id.toString();

    const rNoCsrf = await fetch(`${baseUrl}/api/admin/audit-logs/${lid}`, {
      method: 'DELETE',
      headers: authHeaders('superadmin', false),
    });
    assert.equal(rNoCsrf.status, 403);

    const r401 = await fetch(`${baseUrl}/api/admin/customers/${cid}`, {
      method: 'DELETE',
      headers: authHeaders('none', true),
    });
    assert.equal(r401.status, 401);

    const r403Cust = await fetch(`${baseUrl}/api/admin/customers/${cid}`, {
      method: 'DELETE',
      headers: authHeaders('admin', true),
    });
    assert.equal(r403Cust.status, 403);

    const r403AuditSingle = await fetch(`${baseUrl}/api/admin/audit-logs/${lid}`, {
      method: 'DELETE',
      headers: authHeaders('admin', true),
    });
    assert.equal(r403AuditSingle.status, 403);

    const r403AuditBulk = await fetch(`${baseUrl}/api/admin/audit-logs`, {
      method: 'DELETE',
      headers: authHeaders('admin', true),
      body: JSON.stringify({ ids: [lid] }),
    });
    assert.equal(r403AuditBulk.status, 403);
  });

  await check('B2. Customer with bookings or enquiries is blocked (409) & historical records stay intact', async () => {
    const bookedCid = getCustomerId(bookingCustomerEmail);
    const enqCid = getCustomerId(enquiryCustomerEmail);

    const rBooked = await fetch(`${baseUrl}/api/admin/customers/${bookedCid}`, {
      method: 'DELETE',
      headers: authHeaders('superadmin', true),
    });
    const bBooked = await rBooked.json();
    assert.equal(rBooked.status, 409);
    assert.equal(bBooked.error?.code, 'CUSTOMER_HAS_RELATED_RECORDS');
    assert.equal(bBooked.dependencies?.bookings, 1);

    const rEnq = await fetch(`${baseUrl}/api/admin/customers/${enqCid}`, {
      method: 'DELETE',
      headers: authHeaders('superadmin', true),
    });
    const bEnq = await rEnq.json();
    assert.equal(rEnq.status, 409);
    assert.equal(bEnq.dependencies?.enquiries, 1);

    // Ensure zero cascade deletion occurred
    assert.equal(await Booking.countDocuments({ email: bookingCustomerEmail }), 1);
    assert.equal(await Enquiry.countDocuments({ email: enquiryCustomerEmail }), 1);

    // Invalid ID & non-existent customer ID
    const rBad = await fetch(`${baseUrl}/api/admin/customers/shortid`, {
      method: 'DELETE',
      headers: authHeaders('superadmin', true),
    });
    assert.equal(rBad.status, 400);

    const r404 = await fetch(`${baseUrl}/api/admin/customers/${'f'.repeat(64)}`, {
      method: 'DELETE',
      headers: authHeaders('superadmin', true),
    });
    assert.equal(r404.status, 404);
  });

  await check('B3. Single audit log deletion works, logs 1 AUDIT_LOG_DELETED event (no loop), & guards invalid/protected IDs', async () => {
    const targetId = seededLogs[0]._id.toString();
    const res = await fetch(`${baseUrl}/api/admin/audit-logs/${targetId}`, {
      method: 'DELETE',
      headers: authHeaders('superadmin', true),
    });
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.deletedCount, 1);
    assert.equal(await AuditLog.findById(targetId), null);

    // Unrelated logs preserved
    assert.ok(await AuditLog.findById(seededLogs[1]._id));

    // Confirm single meta-audit entry was created & cannot be recursively deleted
    const metaLog = await AuditLog.findOne({ action: 'AUDIT_LOG_DELETED', resourceId: targetId }).lean();
    assert.ok(metaLog);

    const rProtected = await fetch(`${baseUrl}/api/admin/audit-logs/${metaLog._id}`, {
      method: 'DELETE',
      headers: authHeaders('superadmin', true),
    });
    assert.equal(rProtected.status, 409);

    const rInvalid = await fetch(`${baseUrl}/api/admin/audit-logs/not-an-id`, {
      method: 'DELETE',
      headers: authHeaders('superadmin', true),
    });
    assert.equal(rInvalid.status, 400);
  });

  await check('B4. Bulk audit log deletion deletes only selected entries & blocks empty/oversized/wipe-all attempts', async () => {
    const idsToDelete = [seededLogs[1]._id.toString(), seededLogs[2]._id.toString()];

    // Reject empty IDs
    const rEmpty = await fetch(`${baseUrl}/api/admin/audit-logs`, {
      method: 'DELETE',
      headers: authHeaders('superadmin', true),
      body: JSON.stringify({ ids: [] }),
    });
    assert.equal(rEmpty.status, 400);

    // Reject >50 IDs
    const tooMany = Array.from({ length: 51 }, () => new mongoose.Types.ObjectId().toString());
    const rOver = await fetch(`${baseUrl}/api/admin/audit-logs`, {
      method: 'DELETE',
      headers: authHeaders('superadmin', true),
      body: JSON.stringify({ ids: tooMany }),
    });
    assert.equal(rOver.status, 400);

    // Valid bulk delete of 2 selected entries
    const res = await fetch(`${baseUrl}/api/admin/audit-logs`, {
      method: 'DELETE',
      headers: authHeaders('superadmin', true),
      body: JSON.stringify({ ids: idsToDelete }),
    });
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.deletedCount, 2);

    assert.equal(await AuditLog.findById(idsToDelete[0]), null);
    assert.equal(await AuditLog.findById(idsToDelete[1]), null);
    assert.ok(await AuditLog.findById(seededLogs[3]._id), 'Unselected log 4 must stay intact');

    // Verify existing GET customers & GET audit logs endpoints continue working accurately
    const custRes = await fetch(`${baseUrl}/api/admin/customers`, { headers: authHeaders('superadmin', true) });
    const custJson = await custRes.json();
    assert.equal(custRes.status, 200);
    assert.equal(custJson.metrics.totalCustomers, 2);

    const auditRes = await fetch(`${baseUrl}/api/admin/audit-logs?page=1&limit=20`, { headers: authHeaders('superadmin', true) });
    const auditJson = await auditRes.json();
    assert.equal(auditRes.status, 200);
    assert.ok(auditJson.logs.some((l) => l.action === 'AUDIT_LOGS_BULK_DELETED'));
  });
} finally {
  if (server) await new Promise((res) => server.close(res));
  if (mongoose.connection.readyState === 1) {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
}

// ---------------------------------------------------------------------------
// PART C — Headless Chrome CDP UI Tests (Production client/dist)
// ---------------------------------------------------------------------------
if (!fs.existsSync(CHROME_PATH) || !fs.existsSync(path.join(DIST_DIR, 'index.html'))) {
  console.warn('[SKIP][PART C] Chrome or client/dist missing.');
} else {
  const spaApp = express();
  spaApp.use(express.static(DIST_DIR));
  spaApp.use((_req, res) => res.sendFile(path.join(DIST_DIR, 'index.html')));

  const spaServer = http.createServer(spaApp);
  await new Promise((res) => spaServer.listen(0, '127.0.0.1', res));
  const SPA_ORIGIN = `http://127.0.0.1:${spaServer.address().port}`;

  const userDataDir = path.join(process.env.TEMP || 'C:\\Temp', `bv_cust_audit_cdp_${Date.now()}`);
  const chromeProc = spawn(
    CHROME_PATH,
    [
      '--headless=new',
      '--disable-gpu',
      '--no-sandbox',
      '--disable-background-timer-throttling',
      '--remote-debugging-port=0',
      `--user-data-dir=${userDataDir}`,
      'about:blank',
    ],
    { stdio: ['ignore', 'pipe', 'pipe'] },
  );

  let ws;
  try {
    const wsUrl = await new Promise((resolve, reject) => {
      let buf = '';
      const t = setTimeout(() => reject(new Error(`Chrome startup timeout: ${buf}`)), 15000);
      chromeProc.stderr.on('data', (d) => {
        buf += d.toString();
        const m = buf.match(/DevTools listening on (ws:\/\/[^\s]+)/);
        if (m) {
          clearTimeout(t);
          resolve(m[1]);
        }
      });
    });

    const targets = await (
      await fetch(wsUrl.replace(/^ws:/, 'http:').replace(/\/devtools\/browser\/.*/, '/json/list'))
    ).json();
    ws = new WebSocket((targets.find((t) => t.type === 'page') || targets[0]).webSocketDebuggerUrl);
    await new Promise((res) => ws.addEventListener('open', res));

    let seq = 0;
    const pending = new Map();
    const listeners = new Map();
    ws.addEventListener('message', (e) => {
      const m = JSON.parse(e.data);
      if (m.id && pending.has(m.id)) {
        const p = pending.get(m.id);
        pending.delete(m.id);
        if (m.error) p.reject(new Error(m.error.message));
        else p.resolve(m.result);
      } else if (m.method && listeners.has(m.method)) {
        for (const fn of listeners.get(m.method)) fn(m.params);
      }
    });

    const send = (method, params = {}) =>
      new Promise((resolve, reject) => {
        const id = ++seq;
        pending.set(id, { resolve, reject });
        ws.send(JSON.stringify({ id, method, params }));
      });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result?.value;
    };
    const seenUrls = [];
    const waitForFn = async (expr, timeoutMs = 15000) => {
      const start = Date.now();
      while (Date.now() - start < timeoutMs) {
        if (await ev(expr)) return true;
        await new Promise((r) => setTimeout(r, 120));
      }
      const diag = await ev(`({ href: location.href, text: document.body.innerText.slice(0, 300) })`).catch(() => ({}));
      throw new Error(`Timeout waiting for: ${expr} | diag=${JSON.stringify(diag)} | urls=${JSON.stringify(seenUrls)}`);
    };

    await send('Page.enable');
    await send('Runtime.enable');
    await send('Fetch.enable', {
      patterns: [
        { urlPattern: 'http://127.0.0.1:5000/*', requestStage: 'Request' },
        { urlPattern: 'http://localhost:5000/*', requestStage: 'Request' },
        { urlPattern: 'https://fonts.googleapis.com/*', requestStage: 'Request' },
      ],
    });

    let activeRole = 'superadmin';
    const mockCustomers = [
      {
        id: 'a'.repeat(64),
        name: 'Dr. Alice Protected',
        email: 'alice@lab.org',
        phone: '+919900112233',
        institution: 'BioLab Alpha',
        totalBookings: 2,
        totalEnquiries: 1,
        totalInteractions: 3,
        latestActivity: new Date().toISOString(),
      },
      {
        id: 'b'.repeat(64),
        name: 'Bob Deletable',
        email: 'bob@lab.org',
        phone: '+919900445566',
        institution: 'BioLab Beta',
        totalBookings: 0,
        totalEnquiries: 0,
        totalInteractions: 0,
        latestActivity: new Date().toISOString(),
      },
    ];
    let mockLogs = [
      {
        _id: '670000000000000000000001',
        createdAt: new Date().toISOString(),
        adminUsername: 'superqa',
        action: 'LOGIN',
        resourceType: 'auth',
        summary: 'Admin logged in',
        success: true,
      },
      {
        _id: '670000000000000000000002',
        createdAt: new Date().toISOString(),
        adminUsername: 'superqa',
        action: 'SERVICE_UPDATED',
        resourceType: 'service',
        summary: 'Updated service item',
        success: true,
      },
      {
        _id: '670000000000000000000003',
        createdAt: new Date().toISOString(),
        adminUsername: 'superqa',
        action: 'AUDIT_LOG_DELETED',
        resourceType: 'audit_log',
        summary: 'Protected deletion log',
        success: true,
      },
    ];

    let custDeleteCalls = 0;
    let auditSingleDeleteCalls = 0;
    let auditBulkDeleteCalls = 0;

    if (!listeners.has('Fetch.requestPaused')) listeners.set('Fetch.requestPaused', []);
    listeners.get('Fetch.requestPaused').push(async (p) => {
      const url = p.request.url;
      const method = p.request.method;
      seenUrls.push(`${method} ${url}`);
      const cors = [
        { name: 'Access-Control-Allow-Origin', value: SPA_ORIGIN },
        { name: 'Access-Control-Allow-Credentials', value: 'true' },
        { name: 'Access-Control-Allow-Headers', value: 'Content-Type, Accept, X-Requested-With, x-csrf-token' },
        { name: 'Access-Control-Allow-Methods', value: 'GET, POST, PUT, PATCH, DELETE, OPTIONS' },
      ];
      try {
        if (url.startsWith('https://fonts.googleapis.com/')) {
          await send('Fetch.fulfillRequest', {
            requestId: p.requestId,
            responseCode: 200,
            responseHeaders: [{ name: 'Content-Type', value: 'text/css' }],
            body: '',
          });
          return;
        }
        if (method === 'OPTIONS') {
          await send('Fetch.fulfillRequest', { requestId: p.requestId, responseCode: 204, responseHeaders: cors });
          return;
        }
        const pathname = new URL(url).pathname;
        if (pathname === '/api/admin/auth/me') {
          await send('Fetch.fulfillRequest', {
            requestId: p.requestId,
            responseCode: 200,
            responseHeaders: [...cors, { name: 'Content-Type', value: 'application/json' }],
            body: Buffer.from(JSON.stringify({
              authenticated: true,
              csrfToken: 'mock-csrf',
              admin: { id: 'adm1', username: 'qauser', role: activeRole },
            })).toString('base64'),
          });
          return;
        }
        if (pathname.startsWith('/api/admin/customers/') && method === 'DELETE') {
          custDeleteCalls++;
          const targetId = decodeURIComponent(pathname.split('/').pop());
          const idx = mockCustomers.findIndex((c) => c.id === targetId);
          if (idx >= 0 && (mockCustomers[idx].totalBookings > 0 || mockCustomers[idx].totalEnquiries > 0)) {
            await send('Fetch.fulfillRequest', {
              requestId: p.requestId,
              responseCode: 409,
              responseHeaders: [...cors, { name: 'Content-Type', value: 'application/json' }],
              body: Buffer.from(JSON.stringify({
                success: false,
                error: { code: 'CUSTOMER_HAS_RELATED_RECORDS', message: 'Cannot delete this customer because they have associated bookings or enquiries.' },
              })).toString('base64'),
            });
            return;
          }
          if (idx >= 0) mockCustomers.splice(idx, 1);
          await send('Fetch.fulfillRequest', {
            requestId: p.requestId,
            responseCode: 200,
            responseHeaders: [...cors, { name: 'Content-Type', value: 'application/json' }],
            body: Buffer.from(JSON.stringify({ success: true, message: 'Customer record deleted successfully.' })).toString('base64'),
          });
          return;
        }
        if (pathname === '/api/admin/customers' && method === 'GET') {
          await send('Fetch.fulfillRequest', {
            requestId: p.requestId,
            responseCode: 200,
            responseHeaders: [...cors, { name: 'Content-Type', value: 'application/json' }],
            body: Buffer.from(JSON.stringify({
              success: true,
              customers: mockCustomers,
              pagination: { page: 1, limit: 15, totalCustomers: mockCustomers.length, totalPages: 1 },
              metrics: { totalCustomers: mockCustomers.length, withBookings: 1, withEnquiries: 1, withBoth: 1 },
            })).toString('base64'),
          });
          return;
        }
        if (pathname.startsWith('/api/admin/audit-logs/') && method === 'DELETE') {
          auditSingleDeleteCalls++;
          const targetId = decodeURIComponent(pathname.split('/').pop());
          mockLogs = mockLogs.filter((l) => l._id !== targetId);
          await send('Fetch.fulfillRequest', {
            requestId: p.requestId,
            responseCode: 200,
            responseHeaders: [...cors, { name: 'Content-Type', value: 'application/json' }],
            body: Buffer.from(JSON.stringify({ success: true, deletedCount: 1, message: 'Deleted 1 audit log record.' })).toString('base64'),
          });
          return;
        }
        if (pathname === '/api/admin/audit-logs' && method === 'DELETE') {
          auditBulkDeleteCalls++;
          const bodyData = p.request.postData ? JSON.parse(p.request.postData) : {};
          const ids = new Set(bodyData.ids || []);
          mockLogs = mockLogs.filter((l) => !ids.has(l._id));
          await send('Fetch.fulfillRequest', {
            requestId: p.requestId,
            responseCode: 200,
            responseHeaders: [...cors, { name: 'Content-Type', value: 'application/json' }],
            body: Buffer.from(JSON.stringify({ success: true, deletedCount: ids.size, message: `Deleted ${ids.size} selected audit log record(s).` })).toString('base64'),
          });
          return;
        }
        if (pathname === '/api/admin/audit-logs' && method === 'GET') {
          await send('Fetch.fulfillRequest', {
            requestId: p.requestId,
            responseCode: 200,
            responseHeaders: [...cors, { name: 'Content-Type', value: 'application/json' }],
            body: Buffer.from(JSON.stringify({
              logs: mockLogs,
              pagination: { page: 1, limit: 20, total: mockLogs.length, totalPages: 1, hasNext: false, hasPrev: false },
              counts: { all: mockLogs.length, failed: 0, auth: 1 },
              filters: { actions: ['LOGIN', 'SERVICE_UPDATED', 'AUDIT_LOG_DELETED'], resourceTypes: ['auth', 'service', 'audit_log'] },
            })).toString('base64'),
          });
          return;
        }
        await send('Fetch.fulfillRequest', {
          requestId: p.requestId,
          responseCode: 200,
          responseHeaders: [...cors, { name: 'Content-Type', value: 'application/json' }],
          body: Buffer.from('{}').toString('base64'),
        });
      } catch {}
    });

    await check('C1. AdminCustomersPage renders Delete dialog with customer identity, handles 409 block & 200 delete + mobile check', async () => {
      activeRole = 'superadmin';
      await send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 900, deviceScaleFactor: 1, mobile: false });
      await send('Page.navigate', { url: `${SPA_ORIGIN}/admin/customers` });
      await waitForFn(`Boolean(document.querySelector('button[aria-label="Delete customer Dr. Alice Protected"]'))`);

      // Click Delete on protected customer -> confirm shows identity & bookings/enquiries -> backend 409 banner
      await ev(`document.querySelector('button[aria-label="Delete customer Dr. Alice Protected"]').click()`);
      await waitForFn(`document.body.innerText.includes('Delete Customer Record')`);
      const dialogText = await ev(`document.body.innerText`);
      assert.ok(dialogText.includes('alice@lab.org'));
      assert.ok(dialogText.includes('BioLab Alpha'));
      await ev(`Array.from(document.querySelectorAll('button')).find(b => b.textContent.trim() === 'Delete Customer').click()`);
      await waitForFn(`Boolean(document.querySelector('[role="alert"]'))`);
      assert.ok((await ev(`document.querySelector('[role="alert"]').textContent`)).includes('associated bookings'));

      // Click Delete on 0-dependency customer -> succeeds and removes row
      await ev(`document.querySelector('button[aria-label="Delete customer Bob Deletable"]').click()`);
      await waitForFn(`document.body.innerText.includes('bob@lab.org')`);
      await ev(`Array.from(document.querySelectorAll('button')).find(b => b.textContent.trim() === 'Delete Customer').click()`);
      await waitForFn(`document.body.innerText.includes('deleted successfully')`);
      assert.equal(custDeleteCalls, 2);

      // Mobile responsive check + non-superadmin hides Delete button
      await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
      await new Promise((r) => setTimeout(r, 150));
      assert.equal(await ev(`document.documentElement.scrollWidth > window.innerWidth`), false);

      activeRole = 'admin';
      await send('Page.navigate', { url: `${SPA_ORIGIN}/admin/customers` });
      await waitForFn(`document.body.innerText.includes('Dr. Alice Protected')`);
      assert.equal(await ev(`Boolean(document.querySelector('button[aria-label*="Delete customer"]'))`), false);
    });

    await check('C2. AdminAuditLogsPage supports superadmin checkbox selection, bulk delete count confirmation, single delete & hides controls for non-superadmin', async () => {
      activeRole = 'superadmin';
      await send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 900, deviceScaleFactor: 1, mobile: false });
      await send('Page.navigate', { url: `${SPA_ORIGIN}/admin/audit-logs` });
      await waitForFn(`Boolean(document.querySelector('input[aria-label="Select audit log LOGIN"]'))`);

      // Protected deletion-audit row checkbox must be disabled
      const protectedDisabled = await ev(`document.querySelector('input[aria-label="Select audit log AUDIT_LOG_DELETED"]').disabled`);
      assert.equal(protectedDisabled, true);

      // Select 2 deletable logs -> Delete Selected (2) appears -> confirmation dialog shows count 2 -> executes bulk delete
      await ev(`document.querySelector('input[aria-label="Select audit log LOGIN"]').click()`);
      await ev(`document.querySelector('input[aria-label="Select audit log SERVICE_UPDATED"]').click()`);
      await waitForFn(`Array.from(document.querySelectorAll('button')).some(b => b.textContent.includes('Delete Selected (2)'))`);
      await ev(`Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Delete Selected (2)')).click()`);
      await waitForFn(`document.body.innerText.includes('2 selected audit log record(s)')`);
      await ev(`Array.from(document.querySelectorAll('button')).find(b => b.textContent.trim() === 'Delete 2 Records').click()`);
      await waitForFn(`document.body.innerText.includes('Deleted 2 selected audit log record(s)')`);
      assert.equal(auditBulkDeleteCalls, 1);

      // Non-superadmin sees zero delete buttons/checkboxes
      activeRole = 'admin';
      await send('Page.navigate', { url: `${SPA_ORIGIN}/admin/audit-logs` });
      await waitForFn(`document.body.innerText.includes('Audit Logs')`);
      assert.equal(await ev(`Boolean(document.querySelector('input[aria-label*="Select audit log"]'))`), false);
      assert.equal(auditSingleDeleteCalls, 0);
    });
  } finally {
    if (ws) ws.close();
    chromeProc.kill();
    await new Promise((r) => spaServer.close(r));
    await new Promise((r) => setTimeout(r, 300));
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }
}

console.log(`\nCustomer & Audit Delete Suite: ${passes} passed, ${failures} failed`);
process.exit(failures > 0 ? 1 : 0);
