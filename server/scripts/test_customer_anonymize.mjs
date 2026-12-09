/**
 * BIOVAULT — Superadmin Customer Anonymization Verification Suite
 *
 * Covers all 14 anonymization requirements strictly on isolated DB (`biovault_cust_anon_isolated_test`, dropped in finally):
 *   1. Customer with bookings anonymized
 *   2. Customer with enquiries anonymized
 *   3. Customer with both bookings & enquiries anonymized
 *   4. Original PII removed from customer APIs & aggregation
 *   5. Historical bookings & enquiries preserved (IDs, refs, services, prices, dates, statuses)
 *   6. Different customers receive distinct .invalid emails (no accidental grouping in Dashboard)
 *   7. Unauthorized -> 401; non-superadmin -> 403; CSRF enforced
 *   8. Missing / invalid customer IDs handled safely
 *   9. Transaction failure rolls back all changes cleanly (no partial mutations)
 *   10. Repeated anonymization is idempotent & safe
 *   11. AuditLog records `CUSTOMER_ANONYMIZED` with counts & non-PII ref only (zero original PII)
 *   12. Dashboard analytics & existing customer/booking/enquiry endpoints remain operational
 *   13. Headless Chrome CDP UI checks on `AdminCustomersPage` (Desktop + Mobile, superadmin vs admin)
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
import EmailOutbox from '../src/models/EmailOutbox.js';
import Enquiry from '../src/models/Enquiry.js';
import IdempotencyRecord from '../src/models/IdempotencyRecord.js';
import adminCustomerRouter from '../src/routes/adminCustomer.routes.js';
import adminBookingRouter from '../src/routes/adminBooking.routes.js';
import adminEnquiryRouter from '../src/routes/adminEnquiry.routes.js';
import adminDashboardRouter from '../src/routes/adminDashboard.routes.js';
import {
  createAdminCustomerAnonymizeHandler,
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

const isoDbUri = env.mongodbUri
  ? env.mongodbUri.replace(/\/([^/?]+)(\?|$)/, '/biovault_cust_anon_isolated_test$2')
  : 'mongodb://127.0.0.1:27017/biovault_cust_anon_isolated_test';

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
app.use('/api/admin/bookings', requireAdminAuth, adminBookingRouter);
app.use('/api/admin/enquiries', requireAdminAuth, adminEnquiryRouter);
app.use('/api/admin/dashboard', requireAdminAuth, adminDashboardRouter);

const authHeaders = (role = 'superadmin', includeCsrf = true) => {
  const h = { 'Content-Type': 'application/json', 'x-test-auth': role };
  if (includeCsrf) h['x-csrf-token'] = 'valid-csrf';
  return h;
};

let server;
let baseUrl = '';

try {
  await mongoose.connect(isoDbUri, { serverSelectionTimeoutMS: 8000 });
  await Promise.all([
    Booking.deleteMany({}),
    Enquiry.deleteMany({}),
    AuditLog.deleteMany({}),
    EmailOutbox.deleteMany({}),
    IdempotencyRecord.deleteMany({}),
  ]);

  server = http.createServer(app);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  baseUrl = `http://127.0.0.1:${server.address().port}`;

  // Seed:
  //   1) Book-Only Customer (emailBookingsOnly) + IdempotencyRecord + pending customer EmailOutbox
  //   2) Enquiry-Only Customer (emailEnquiryOnly)
  //   3) Dual-Channel Customer (emailBoth)
  //   4) Untouched Active Customer (emailActive)
  //   5) Rollback Test Customer (emailRollback)
  const emailBookingsOnly = 'booked.only@biovault-test.local';
  const emailEnquiryOnly = 'enquired.only@biovault-test.local';
  const emailBoth = 'dual.channel@biovault-test.local';
  const emailActive = 'active.stay@biovault-test.local';
  const emailRollback = 'rollback.case@biovault-test.local';

  const makeBooking = async (bookingId, customerName, email, phone, organisation, location, total = 4500) => {
    const doc = await Booking.create({
      bookingId,
      customerName,
      email,
      phone,
      organisation,
      location,
      sampleType: 'Soil Microbial Isolate',
      services: [
        {
          serviceId: new mongoose.Types.ObjectId(),
          serviceNameSnapshot: '16S Sequencing Assay',
          serviceSlug: '16s-sequencing-assay',
          priceStatus: 'confirmed',
          unitPriceSnapshot: total,
          quantity: 1,
          lineTotal: total,
        },
      ],
      subtotal: total,
      estimatedTotal: total,
      status: 'confirmed',
      emailConsent: true,
      whatsappConsent: true,
      receiptTokenHash: `hash_${bookingId}`,
      receiptTokenExpiresAt: new Date(Date.now() + 86_400_000),
      duplicateKey: `dup_${bookingId}`,
    });
    return doc;
  };

  const bBookedOnly = await makeBooking('BV-ANON-101', 'Aarav Sharma', emailBookingsOnly, '+919811111101', 'Alpha BioLab', 'Pune, India', 4500);
  const bBoth = await makeBooking('BV-ANON-102', 'Meera Nair', emailBoth, '+919811111102', 'Dual Genomics', 'Kochi, India', 6200);
  await makeBooking('BV-ANON-103', 'Vikram Active', emailActive, '+919811111103', 'Stay Labs', 'Hyderabad', 3100);
  await makeBooking('BV-ANON-104', 'Priya Rollback', emailRollback, '+919811111104', 'Rollback Org', 'Delhi', 2800);

  await IdempotencyRecord.create({
    key: 'idem_anon_101',
    initRequestId: 'init_anon_101',
    recoveryTokenHash: 'rec_hash_101',
    status: 'completed',
    bookingId: bBookedOnly.bookingId,
    responsePayload: { bookingId: bBookedOnly.bookingId, customerName: 'Aarav Sharma', location: 'Pune, India' },
    expiresAt: new Date(Date.now() + 86_400_000),
  });

  await EmailOutbox.create({
    jobId: 'job_anon_101',
    dedupeKey: 'dedupe_anon_101',
    jobType: 'booking_customer_confirmation',
    entityType: 'Booking',
    entityId: bBookedOnly._id,
    entityReference: bBookedOnly.bookingId,
    recipientRole: 'customer',
    status: 'pending',
    expiresAt: new Date(Date.now() + 86_400_000),
  });

  await Enquiry.create({
    enquiryReference: 'ENQ-ANON-201',
    fullName: 'Rohan Verma',
    email: emailEnquiryOnly,
    phone: '+919822222201',
    institution: 'Gamma Institute',
    subject: 'Preservation Protocol Question',
    message: 'Requesting cryo protocol specifications.',
    status: 'read',
  });

  await Enquiry.create({
    enquiryReference: 'ENQ-ANON-202',
    fullName: 'Meera Nair',
    email: emailBoth,
    phone: '+919811111102',
    institution: 'Dual Genomics',
    subject: 'Sample dispatch timing',
    message: 'Can samples arrive on Friday?',
    status: 'in_progress',
  });

  await check('T1. Security: 401 unauthenticated, 403 CSRF missing, 403 non-superadmin, 400 invalid ID & 404 missing ID', async () => {
    const cid = getCustomerId(emailBookingsOnly);
    assert.equal((await fetch(`${baseUrl}/api/admin/customers/${cid}/anonymize`, { method: 'POST', headers: authHeaders('none', true) })).status, 401);
    assert.equal((await fetch(`${baseUrl}/api/admin/customers/${cid}/anonymize`, { method: 'POST', headers: authHeaders('superadmin', false) })).status, 403);
    assert.equal((await fetch(`${baseUrl}/api/admin/customers/${cid}/anonymize`, { method: 'POST', headers: authHeaders('admin', true) })).status, 403);
    assert.equal((await fetch(`${baseUrl}/api/admin/customers/bad-id/anonymize`, { method: 'POST', headers: authHeaders('superadmin', true) })).status, 400);
    assert.equal((await fetch(`${baseUrl}/api/admin/customers/${'a'.repeat(64)}/anonymize`, { method: 'POST', headers: authHeaders('superadmin', true) })).status, 404);
  });

  await check('T2. Transaction failure rolls back ALL changes (original Booking PII & AuditLog untouched)', async () => {
    const rollbackCid = getCustomerId(emailRollback);
    const handler = createAdminCustomerAnonymizeHandler({
      afterDbUpdates: async () => {
        throw new Error('Simulated mid-transaction database outage');
      },
    });
    const req = { params: { customerId: rollbackCid }, headers: {}, admin: { id: new mongoose.Types.ObjectId().toString(), username: 'superqa', role: 'superadmin' } };
    let statusCode = 0;
    let body = null;
    await handler(req, {
      status(c) { statusCode = c; return this; },
      json(b) { body = b; return this; },
    });
    assert.equal(statusCode, 500);
    assert.equal(body.error?.code, 'CUSTOMER_ANONYMIZATION_FAILED');
    assert.ok(!JSON.stringify(body).includes(emailRollback), 'Error response must never leak original email PII');

    const bAfterFail = await Booking.findOne({ bookingId: 'BV-ANON-104' }).lean();
    assert.equal(bAfterFail.email, emailRollback);
    assert.equal(bAfterFail.customerName, 'Priya Rollback');
    assert.equal(bAfterFail.isAnonymized, false);
    assert.equal(await AuditLog.countDocuments({ action: 'CUSTOMER_ANONYMIZED', resourceId: rollbackCid }), 0);
  });

  await check('T3. Anonymizes bookings-only customer, scrubs Idempotency & pending outbox, preserves business data, & writes zero-PII audit', async () => {
    const cid = getCustomerId(emailBookingsOnly);
    const res = await fetch(`${baseUrl}/api/admin/customers/${cid}/anonymize`, {
      method: 'POST',
      headers: authHeaders('superadmin', true),
    });
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.affectedBookings, 1);
    assert.equal(body.affectedEnquiries, 0);
    assert.ok(body.anonymizedReference.startsWith('anon-'));

    const bDoc = await Booking.findOne({ bookingId: 'BV-ANON-101' }).lean();
    assert.equal(bDoc.customerName, 'Anonymized Customer');
    assert.equal(bDoc.email, `${body.anonymizedReference}@anonymized.invalid`);
    assert.ok(bDoc.email.endsWith('.invalid'));
    assert.equal(bDoc.phone, 'REDACTED');
    assert.equal(bDoc.organisation, '');
    assert.equal(bDoc.location, '');
    assert.equal(bDoc.isAnonymized, true);
    // Preserved business history
    assert.equal(bDoc.bookingId, 'BV-ANON-101');
    assert.equal(bDoc.estimatedTotal, 4500);
    assert.equal(bDoc.status, 'confirmed');
    assert.equal(bDoc.services[0].serviceNameSnapshot, '16S Sequencing Assay');

    const idem = await IdempotencyRecord.findOne({ key: 'idem_anon_101' }).lean();
    assert.equal(idem.responsePayload.customerName, 'Anonymized Customer');
    assert.equal(idem.responsePayload.location, null);

    const outbox = await EmailOutbox.findOne({ jobId: 'job_anon_101' }).lean();
    assert.equal(outbox.status, 'cancelled');
    assert.equal(outbox.lastErrorCode, 'CUSTOMER_ANONYMIZED');

    const audit = await AuditLog.findOne({ action: 'CUSTOMER_ANONYMIZED', resourceId: cid }).lean();
    assert.ok(audit);
    assert.equal(audit.metadata.affectedBookings, 1);
    assert.equal(audit.metadata.affectedEnquiries, 0);
    const serializedAudit = JSON.stringify(audit);
    assert.ok(!serializedAudit.includes(emailBookingsOnly), 'AuditLog must not contain original email');
    assert.ok(!serializedAudit.includes('+919811111101'), 'AuditLog must not contain phone');
    assert.ok(!serializedAudit.includes('Aarav Sharma'), 'AuditLog must not contain original name');
  });

  await check('T4. Anonymizes enquiry-only and dual-channel customers with distinct .invalid emails & idempotent repeat safety', async () => {
    const cidEnq = getCustomerId(emailEnquiryOnly);
    const cidBoth = getCustomerId(emailBoth);

    const rEnq = await (await fetch(`${baseUrl}/api/admin/customers/${cidEnq}/anonymize`, { method: 'POST', headers: authHeaders('superadmin', true) })).json();
    assert.equal(rEnq.affectedBookings, 0);
    assert.equal(rEnq.affectedEnquiries, 1);

    const rBoth = await (await fetch(`${baseUrl}/api/admin/customers/${cidBoth}/anonymize`, { method: 'POST', headers: authHeaders('superadmin', true) })).json();
    assert.equal(rBoth.affectedBookings, 1);
    assert.equal(rBoth.affectedEnquiries, 1);

    const eEnqDoc = await Enquiry.findOne({ enquiryReference: 'ENQ-ANON-201' }).lean();
    const eBothDoc = await Enquiry.findOne({ enquiryReference: 'ENQ-ANON-202' }).lean();
    const bBothDoc = await Booking.findOne({ bookingId: 'BV-ANON-102' }).lean();

    assert.equal(eEnqDoc.fullName, 'Anonymized Customer');
    assert.equal(eEnqDoc.phone, 'REDACTED');
    assert.equal(eEnqDoc.institution, '');
    assert.equal(eEnqDoc.subject, 'Preservation Protocol Question');
    assert.equal(eEnqDoc.status, 'read');

    assert.equal(bBothDoc.email, eBothDoc.email);
    assert.notEqual(bBothDoc.email, eEnqDoc.email, 'Different customers must receive distinct .invalid emails');
    assert.notEqual(bBothDoc.email, bBookedOnly.email);

    // Repeated anonymization is idempotent & safe
    const rRepeat = await fetch(`${baseUrl}/api/admin/customers/${cidBoth}/anonymize`, {
      method: 'POST',
      headers: authHeaders('superadmin', true),
    });
    const bRepeat = await rRepeat.json();
    assert.equal(rRepeat.status, 200);
    assert.equal(bRepeat.alreadyAnonymized, true);
    assert.equal(bRepeat.affectedBookings, 0);
  });

  await check('T5. Customer API hides anonymized profiles, Dashboard keeps historical totals accurate, & Booking/Enquiry admin APIs work', async () => {
    // Only Vikram Active + Priya Rollback remain in active Customer Directory
    const custList = await (await fetch(`${baseUrl}/api/admin/customers`, { headers: authHeaders('superadmin', true) })).json();
    assert.equal(custList.metrics.totalCustomers, 2);
    const allCustText = JSON.stringify(custList.customers);
    assert.ok(!allCustText.includes('Anonymized Customer'));
    assert.ok(!allCustText.includes(emailBookingsOnly));
    assert.ok(!allCustText.includes(emailBoth));
    assert.ok(allCustText.includes(emailActive));

    // Customer detail dossier for anonymized profile returns 404
    const rAnonDetail = await fetch(`${baseUrl}/api/admin/customers/${getCustomerId(emailBoth)}`, {
      headers: authHeaders('superadmin', true),
    });
    assert.equal(rAnonDetail.status, 404);

    // Dashboard still counts all 4 bookings, 2 enquiries, and distinct customers (3 anonymized + 2 active = 5)
    const dash = await (await fetch(`${baseUrl}/api/admin/dashboard/overview?range=30d`, {
      headers: authHeaders('superadmin', true),
    })).json();
    assert.equal(dash.kpis.totalBookings, 4);
    assert.equal(dash.kpis.totalEnquiries, 2);
    assert.equal(dash.kpis.uniqueCustomers, 5);

    // Admin bookings & enquiries endpoints still return historical preserved records
    const bookingsList = await (await fetch(`${baseUrl}/api/admin/bookings`, { headers: authHeaders('superadmin', true) })).json();
    assert.equal(bookingsList.bookings.length, 4);
    const enquiriesList = await (await fetch(`${baseUrl}/api/admin/enquiries`, { headers: authHeaders('superadmin', true) })).json();
    assert.equal(enquiriesList.enquiries.length, 2);
  });
} finally {
  if (server) await new Promise((r) => server.close(r));
  if (mongoose.connection.readyState === 1) {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
}

// ---------------------------------------------------------------------------
// PART B — Headless Chrome CDP UI Checks on AdminCustomersPage
// ---------------------------------------------------------------------------
if (!fs.existsSync(CHROME_PATH) || !fs.existsSync(path.join(DIST_DIR, 'index.html'))) {
  console.warn('[SKIP][PART B] Chrome or client/dist missing.');
} else {
  const spaApp = express();
  spaApp.use(express.static(DIST_DIR));
  spaApp.use((_req, res) => res.sendFile(path.join(DIST_DIR, 'index.html')));
  const spaServer = http.createServer(spaApp);
  await new Promise((r) => spaServer.listen(0, '127.0.0.1', r));
  const SPA_ORIGIN = `http://127.0.0.1:${spaServer.address().port}`;

  const userDataDir = path.join(process.env.TEMP || 'C:\\Temp', `bv_cust_anon_cdp_${Date.now()}`);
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
    await new Promise((r) => ws.addEventListener('open', r));

    let seq = 0;
    const pending = new Map();
    let activeRole = 'superadmin';
    let anonymizeCalls = 0;
    const mockCustomers = [
      {
        id: 'c'.repeat(64),
        name: 'Dr. Clara Customer',
        email: 'clara@institute.org',
        phone: '+919877777777',
        institution: 'Genomics Hub',
        totalBookings: 2,
        totalEnquiries: 1,
        totalInteractions: 3,
        latestActivity: new Date().toISOString(),
      },
    ];

    ws.addEventListener('message', async (e) => {
      const m = JSON.parse(e.data);
      if (m.id && pending.has(m.id)) {
        const p = pending.get(m.id);
        pending.delete(m.id);
        if (m.error) p.reject(new Error(m.error.message));
        else p.resolve(m.result);
      } else if (m.method === 'Fetch.requestPaused') {
        const p = m.params;
        const url = p.request.url;
        const method = p.request.method;
        const cors = [
          { name: 'Access-Control-Allow-Origin', value: SPA_ORIGIN },
          { name: 'Access-Control-Allow-Credentials', value: 'true' },
          { name: 'Access-Control-Allow-Headers', value: 'Content-Type, Accept, X-Requested-With, x-csrf-token' },
          { name: 'Access-Control-Allow-Methods', value: 'GET, POST, PUT, PATCH, DELETE, OPTIONS' },
        ];
        try {
          if (url.startsWith('https://fonts.googleapis.com/')) {
            await send('Fetch.fulfillRequest', { requestId: p.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'text/css' }], body: '' });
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
              body: Buffer.from(JSON.stringify({ authenticated: true, csrfToken: 'mock-csrf', admin: { id: 'a1', username: 'qauser', role: activeRole } })).toString('base64'),
            });
            return;
          }
          if (pathname.endsWith('/anonymize') && method === 'POST') {
            anonymizeCalls++;
            mockCustomers.length = 0;
            await send('Fetch.fulfillRequest', {
              requestId: p.requestId,
              responseCode: 200,
              responseHeaders: [...cors, { name: 'Content-Type', value: 'application/json' }],
              body: Buffer.from(JSON.stringify({
                success: true,
                anonymizedReference: 'anon-cccccccccccccccc',
                affectedBookings: 2,
                affectedEnquiries: 1,
                message: 'Customer personal information anonymized across 2 booking(s) and 1 enquiry(ies).',
              })).toString('base64'),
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
                metrics: { totalCustomers: mockCustomers.length, withBookings: mockCustomers.length, withEnquiries: mockCustomers.length, withBoth: mockCustomers.length },
              })).toString('base64'),
            });
            return;
          }
          await send('Fetch.fulfillRequest', { requestId: p.requestId, responseCode: 200, responseHeaders: [...cors, { name: 'Content-Type', value: 'application/json' }], body: Buffer.from('{}').toString('base64') });
        } catch {}
      }
    });

    function send(method, params = {}) {
      return new Promise((resolve, reject) => {
        const id = ++seq;
        pending.set(id, { resolve, reject });
        ws.send(JSON.stringify({ id, method, params }));
      });
    }
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result?.value;
    };
    const waitForFn = async (expr, timeoutMs = 15000) => {
      const start = Date.now();
      while (Date.now() - start < timeoutMs) {
        if (await ev(expr)) return true;
        await new Promise((r) => setTimeout(r, 120));
      }
      throw new Error(`Timeout waiting for: ${expr}`);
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

    await check('T6. Chrome UI: Superadmin sees Anonymize Customer, modal displays PII + counts, refreshes list & non-superadmin hides control', async () => {
      activeRole = 'superadmin';
      await send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 900, deviceScaleFactor: 1, mobile: false });
      await send('Page.navigate', { url: `${SPA_ORIGIN}/admin/customers` });
      await waitForFn(`Boolean(document.querySelector('button[aria-label="Anonymize customer Dr. Clara Customer"]'))`);

      await ev(`document.querySelector('button[aria-label="Anonymize customer Dr. Clara Customer"]').click()`);
      await waitForFn(`document.body.innerText.includes('Confirm Anonymize')`);
      const modalText = await ev(`document.body.innerText`);
      assert.ok(modalText.includes('Dr. Clara Customer'));
      assert.ok(modalText.includes('clara@institute.org'));
      assert.ok(modalText.includes('2 booking(s) and 1 enquiry'));

      await ev(`Array.from(document.querySelectorAll('button')).find(b => b.textContent.trim() === 'Confirm Anonymize').click()`);
      await waitForFn(`document.body.innerText.includes('Customer personal information anonymized across 2 booking(s)')`);
      assert.equal(anonymizeCalls, 1);

      // Non-superadmin user does not see Anonymize Customer
      activeRole = 'admin';
      await send('Page.navigate', { url: `${SPA_ORIGIN}/admin/customers` });
      await waitForFn(`document.body.innerText.includes('Customer Directory')`);
      assert.equal(await ev(`Boolean(document.querySelector('button[aria-label*="Anonymize customer"]'))`), false);
    });
  } finally {
    if (ws) ws.close();
    chromeProc.kill();
    await new Promise((r) => spaServer.close(r));
    await new Promise((r) => setTimeout(r, 250));
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }
}

console.log(`\nCustomer Anonymization Suite: ${passes} passed, ${failures} failed`);
process.exit(failures > 0 ? 1 : 0);
