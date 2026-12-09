/**
 * BIOVAULT — Module I-B3 Durable Email Outbox Verification Suite
 *
 * Explicitly separates:
 *   PART A — Mocked Unit & Fault-Injection Tests (No live DB required; backoff/jitter,
 *            failure classification, secret redaction, PII stripping, dynamic template
 *            reconstruction, stale lease fencing, Apps Script idempotencyKey + 6h cache
 *            simulation, 15s timeout, graceful worker drain).
 *   PART B — Real MongoDB Replica-Set Integration Tests (Runs inside isolated DB
 *            `biovault_ib3_isolated_test` and conflict DB `biovault_ib3_conflict_test`;
 *            NEVER touches the live/main `test` database. Verifies real ACID transactions,
 *            atomic rollbacks, competing workers, stale lease takeover, restart recovery,
 *            retry/dead transitions, parent notification sync, Admin CSRF/RBAC/AuditLog,
 *            and safe index migration).
 *
 * Zero real emails sent. Zero live production/main DB mutations.
 */

import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import express from 'express';
import rateLimit from 'express-rate-limit';
import mongoose from 'mongoose';

import { env } from '../src/config/env.js';
import { csrfProtection } from '../src/middleware/csrfProtection.js';
import { requireAdminAuth } from '../src/middleware/requireAdminAuth.js';
import AbandonedIdempotencyKey from '../src/models/AbandonedIdempotencyKey.js';
import AuditLog from '../src/models/AuditLog.js';
import Booking from '../src/models/Booking.js';
import EmailOutbox from '../src/models/EmailOutbox.js';
import Enquiry from '../src/models/Enquiry.js';
import Guard from '../src/models/Guard.js';
import IdempotencyRecord from '../src/models/IdempotencyRecord.js';
import Service from '../src/models/Service.js';

import { createAdminOutboxHandlers } from '../src/controllers/adminOutbox.controller.js';
import {
  createBookingHandler,
  createInitIdempotencyHandler,
} from '../src/controllers/booking.controller.js';
import { createEnquiryHandler } from '../src/controllers/enquiry.controller.js';
import {
  OUTBOX_BASE_BACKOFF_SECONDS,
  OUTBOX_MAX_AGE_MS,
  OUTBOX_MAX_ATTEMPTS,
  buildBookingOutboxJobDocs,
  buildEnquiryOutboxJobDoc,
  classifyOutboxError,
  computeFailureTransition,
  computeNextRetryDate,
  reconstructOutboxEmail,
  sanitizeOutboxError,
} from '../src/services/email/emailOutboxService.js';
import { createOutboxWorker } from '../src/services/email/emailOutboxWorker.js';
import {
  sendEmail,
  sendViaAppsScript,
  setMockAppsScriptDispatcher,
} from '../src/services/email/emailService.js';
import { runIb3IndexMigration } from './migrate_ib3_indexes.mjs';

let mockedPasses = 0;
let mockedFailures = 0;
let realDbPasses = 0;
let realDbFailures = 0;

async function runMockedTest(name, fn) {
  try {
    await fn();
    console.log(`[PASS][MOCKED] ${name}`);
    mockedPasses++;
  } catch (err) {
    console.error(`[FAIL][MOCKED] ${name}`);
    console.error(`  ${err.stack || err.message}`);
    mockedFailures++;
  }
}

async function runRealTest(name, fn) {
  try {
    await fn();
    console.log(`[PASS][REPLICA-SET] ${name}`);
    realDbPasses++;
  } catch (err) {
    console.error(`[FAIL][REPLICA-SET] ${name}`);
    console.error(`  ${err.stack || err.message}`);
    realDbFailures++;
  }
}

function makeFutureDateStr(daysAhead = 14) {
  const d = new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

console.log('='.repeat(78));
console.log('BIOVAULT Module I-B3: Durable Email Outbox Verification Suite');
console.log('='.repeat(78));
console.log('\n=== PART A: Mocked Unit & Fault-Injection Tests ===');

await runMockedTest('M01. Exponential backoff schedule & configurable quota deferral jitter bounds', () => {
  const baseNow = new Date('2026-12-01T00:00:00.000Z');
  assert.deepStrictEqual(OUTBOX_BASE_BACKOFF_SECONDS, [0, 30, 120, 600, 1800, 7200, 21600, 43200]);

  for (let attempt = 1; attempt <= 7; attempt++) {
    const minDate = computeNextRetryDate({
      attemptCount: attempt,
      category: 'retryable',
      now: baseNow,
      randomFn: () => 0,
    });
    const maxDate = computeNextRetryDate({
      attemptCount: attempt,
      category: 'retryable',
      now: baseNow,
      randomFn: () => 1,
    });
    const expectedBaseMs = OUTBOX_BASE_BACKOFF_SECONDS[attempt] * 1000;
    assert.strictEqual(minDate.getTime() - baseNow.getTime(), Math.round(expectedBaseMs * 0.8));
    assert.strictEqual(maxDate.getTime() - baseNow.getTime(), Math.round(expectedBaseMs * 1.2));
  }

  const quotaMin = computeNextRetryDate({
    attemptCount: 1,
    category: 'quota',
    now: baseNow,
    quotaDelayMs: 6 * 60 * 60 * 1000,
    randomFn: () => 0,
  });
  const quotaMax = computeNextRetryDate({
    attemptCount: 1,
    category: 'quota',
    now: baseNow,
    quotaDelayMs: 6 * 60 * 60 * 1000,
    randomFn: () => 1,
  });
  assert.strictEqual(quotaMin.getTime() - baseNow.getTime(), Math.round(6 * 3600_000 * 0.9));
  assert.strictEqual(quotaMax.getTime() - baseNow.getTime(), Math.round(6 * 3600_000 * 1.1));
});

await runMockedTest('M02. Failure classification: permanent -> dead immediately; retryable/quota -> retry; maxAttempts/72h -> dead', () => {
  const now = new Date('2026-12-01T10:00:00.000Z');
  assert.strictEqual(classifyOutboxError('INVALID_RECIPIENT', 'bad address'), 'permanent');
  assert.strictEqual(classifyOutboxError('HTTP_403', 'Forbidden'), 'permanent');
  assert.strictEqual(classifyOutboxError('CONSENT_REVOKED', 'revoked'), 'permanent');
  assert.strictEqual(classifyOutboxError('QUOTA_EXCEEDED', 'Daily limit reached'), 'quota');
  assert.strictEqual(classifyOutboxError('TIMEOUT', 'Network timeout'), 'retryable');
  assert.strictEqual(classifyOutboxError('HTTP_503', 'Service Unavailable'), 'retryable');

  const permRes = computeFailureTransition({
    job: { attemptCount: 1, maxAttempts: 8, expiresAt: new Date(now.getTime() + OUTBOX_MAX_AGE_MS) },
    rawCode: 'INVALID_RECIPIENT',
    rawMessage: 'bad recipient',
    now,
  });
  assert.strictEqual(permRes.status, 'dead');

  const quotaRes = computeFailureTransition({
    job: { attemptCount: 1, maxAttempts: 8, expiresAt: new Date(now.getTime() + OUTBOX_MAX_AGE_MS) },
    rawCode: 'QUOTA_EXCEEDED',
    rawMessage: 'Service invoked too many times for one day: gmail',
    now,
    quotaDelayMs: 6 * 60 * 60 * 1000,
    randomFn: () => 0.5,
  });
  assert.strictEqual(quotaRes.status, 'retry');
  assert.strictEqual(quotaRes.nextRetryAt.getTime() - now.getTime(), 6 * 60 * 60 * 1000);

  const exhaustedRes = computeFailureTransition({
    job: { attemptCount: 8, maxAttempts: 8, expiresAt: new Date(now.getTime() + OUTBOX_MAX_AGE_MS) },
    rawCode: 'TIMEOUT',
    rawMessage: 'timed out',
    now,
  });
  assert.strictEqual(exhaustedRes.status, 'dead');

  const expiredAgeRes = computeFailureTransition({
    job: { attemptCount: 2, maxAttempts: 8, expiresAt: new Date(now.getTime() - 1000) },
    rawCode: 'TIMEOUT',
    rawMessage: 'timed out',
    now,
  });
  assert.strictEqual(expiredAgeRes.status, 'dead');
});

await runMockedTest('M03. Error sanitization redacts secrets, Bearer tokens, query keys, and stack traces', () => {
  const secretLeak = `Fail with Bearer abc.def.ghi and ?token=supersecrettok & key=k123 session=${env.sessionSecret || 's'} receipt=${env.receiptDerivationSecret || 'r'}\n    at sendViaAppsScript (file.js:12:5)`;
  const cleaned = sanitizeOutboxError('HTTP_500', secretLeak);
  assert.strictEqual(cleaned.code, 'HTTP_500');
  assert.ok(!cleaned.message.includes('abc.def.ghi'), 'Bearer token must be redacted');
  assert.ok(!cleaned.message.includes('supersecrettok'), 'token query param must be redacted');
  assert.ok(!cleaned.message.includes('at sendViaAppsScript'), 'Stack traces must be stripped');
  if (env.sessionSecret) {
    assert.ok(!cleaned.message.includes(env.sessionSecret), 'SESSION_SECRET must be redacted');
  }
  if (env.receiptDerivationSecret) {
    assert.ok(!cleaned.message.includes(env.receiptDerivationSecret), 'RECEIPT_DERIVATION_SECRET must be redacted');
  }
});

await runMockedTest('M04. Outbox jobs store zero PII/bodies and enforce customer emailConsent + unconfigured fallback', () => {
  const sampleBooking = {
    _id: new mongoose.Types.ObjectId(),
    bookingId: 'BV-20261201-NOPII',
    customerName: 'Secret Name PII',
    email: 'secret.customer@example.org',
    phone: '9988776655',
    emailConsent: true,
  };
  const cfgOn = { configured: true, provider: 'apps_script', hasNotificationRecipient: true };
  const jobs = buildBookingOutboxJobDocs(sampleBooking, {
    emailConfig: cfgOn,
    adminRecipient: 'bio26vault@gmail.com',
  });
  assert.strictEqual(jobs.length, 2);
  const serialized = JSON.stringify(jobs);
  assert.ok(!serialized.includes('secret.customer@example.org'));
  assert.ok(!serialized.includes('Secret Name PII'));
  assert.ok(!serialized.includes('9988776655'));
  assert.ok(!serialized.includes('bio26vault@gmail.com'));
  assert.ok(!('html' in jobs[0]) && !('text' in jobs[0]) && !('subject' in jobs[0]));

  const jobsNoConsent = buildBookingOutboxJobDocs(
    { ...sampleBooking, emailConsent: false },
    { emailConfig: cfgOn, adminRecipient: 'bio26vault@gmail.com' },
  );
  assert.strictEqual(jobsNoConsent.length, 1);
  assert.strictEqual(jobsNoConsent[0].jobType, 'booking_admin_notification');
  assert.strictEqual(jobsNoConsent[0].recipientRole, 'booking_admin');

  const jobsUnconfigured = buildBookingOutboxJobDocs(sampleBooking, {
    emailConfig: { configured: false, provider: 'none', hasNotificationRecipient: false },
  });
  assert.strictEqual(jobsUnconfigured.length, 0);

  const enqUnconfigured = buildEnquiryOutboxJobDoc(
    { _id: new mongoose.Types.ObjectId(), enquiryReference: 'ENQ-20261201-AAA111' },
    { emailConfig: { configured: false, provider: 'none', hasNotificationRecipient: false } },
  );
  assert.strictEqual(enqUnconfigured, null);
});

await runMockedTest('M05. Dynamic template reconstruction sets Reply-To/idempotencyKey & enforces live consent/entity check', async () => {
  const bookingIdObj = new mongoose.Types.ObjectId();
  const bookingDoc = {
    _id: bookingIdObj,
    bookingId: 'BV-20261201-RCN1',
    customerName: 'Dr. Kavya Rao',
    email: 'kavya@genomics.in',
    phone: '9876543210',
    preferredDate: makeFutureDateStr(10),
    sampleType: 'Blood',
    totalPrice: 2500,
    emailConsent: true,
    services: [
      { serviceNameSnapshot: 'PCR Assay', quantity: 1, unitPriceSnapshot: 2500, lineTotal: 2500 },
    ],
  };

  const MockBookingModel = {
    findById: (id) => ({
      lean: async () => (String(id) === String(bookingIdObj) ? bookingDoc : null),
    }),
  };

  const cfg = { configured: true, provider: 'apps_script', hasNotificationRecipient: true };
  const custReconstructed = await reconstructOutboxEmail(
    {
      jobId: 'job-cust-1',
      entityType: 'Booking',
      entityId: bookingIdObj,
      entityReference: bookingDoc.bookingId,
      recipientRole: 'customer',
    },
    {
      BookingModel: MockBookingModel,
      configOverride: cfg,
      adminNotificationEmail: 'bio26vault@gmail.com',
      emailFrom: 'bio26vault@gmail.com',
      emailReplyTo: 'biovault26@gmail.com',
    },
  );
  assert.strictEqual(custReconstructed.ok, true);
  assert.strictEqual(custReconstructed.emailParams.to, 'kavya@genomics.in');
  assert.strictEqual(custReconstructed.emailParams.replyTo, 'biovault26@gmail.com');
  assert.strictEqual(custReconstructed.emailParams.idempotencyKey, 'job-cust-1');
  assert.ok(custReconstructed.emailParams.subject.includes('BV-20261201-RCN1'));

  const adminReconstructed = await reconstructOutboxEmail(
    {
      jobId: 'job-adm-1',
      entityType: 'Booking',
      entityId: bookingIdObj,
      entityReference: bookingDoc.bookingId,
      recipientRole: 'booking_admin',
    },
    {
      BookingModel: MockBookingModel,
      configOverride: cfg,
      adminNotificationEmail: 'bio26vault@gmail.com',
      emailFrom: 'bio26vault@gmail.com',
      emailReplyTo: 'biovault26@gmail.com',
    },
  );
  assert.strictEqual(adminReconstructed.ok, true);
  assert.strictEqual(adminReconstructed.emailParams.to, 'bio26vault@gmail.com');
  assert.strictEqual(adminReconstructed.emailParams.idempotencyKey, 'job-adm-1');

  // If consent was revoked prior to delivery, reconstructor blocks send permanently
  bookingDoc.emailConsent = false;
  const revoked = await reconstructOutboxEmail(
    {
      jobId: 'job-cust-2',
      entityType: 'Booking',
      entityId: bookingIdObj,
      entityReference: bookingDoc.bookingId,
      recipientRole: 'customer',
    },
    { BookingModel: MockBookingModel, configOverride: cfg },
  );
  assert.strictEqual(revoked.ok, false);
  assert.strictEqual(revoked.code, 'CONSENT_REVOKED');
});

await runMockedTest('M06. Stale worker lease fencing rejects completion without mutating parent Booking status', async () => {
  const bId = new mongoose.Types.ObjectId();
  let parentUpdated = false;
  const MockOutbox = {
    updateOne: async () => ({ matchedCount: 0, modifiedCount: 0 }),
  };
  const MockBooking = {
    findById: () => ({
      lean: async () => ({
        _id: bId,
        bookingId: 'BV-20261201-FENCE',
        customerName: 'Test',
        email: 'fence@test.org',
        phone: '9876543210',
        preferredDate: makeFutureDateStr(5),
        totalPrice: 1000,
        emailConsent: true,
        services: [],
      }),
    }),
    updateOne: async () => {
      parentUpdated = true;
      return { matchedCount: 1, modifiedCount: 1 };
    },
  };

  const staleWorker = createOutboxWorker({
    workerId: 'stale-worker-1',
    EmailOutbox: MockOutbox,
    Booking: MockBooking,
    isDatabaseConnected: () => true,
    validateEmailConfig: () => ({ configured: true, provider: 'apps_script', hasNotificationRecipient: true }),
    adminNotificationEmail: 'bio26vault@gmail.com',
    emailFrom: 'bio26vault@gmail.com',
    emailReplyTo: 'biovault26@gmail.com',
    sender: async () => ({ success: true, id: 'apps-script-msg-1' }),
  });

  const outcome = await staleWorker.processClaimedJob({
    _id: new mongoose.Types.ObjectId(),
    jobId: 'job-fence-1',
    entityType: 'Booking',
    entityId: bId,
    entityReference: 'BV-20261201-FENCE',
    recipientRole: 'customer',
    leaseVersion: 1,
    attemptCount: 1,
    maxAttempts: 8,
  });

  assert.strictEqual(outcome.outcome, 'fenced');
  assert.strictEqual(parentUpdated, false, 'Fenced worker must NOT overwrite parent status');
});

await runMockedTest('M07. Apps Script idempotencyKey relay, cache deduplication, and timeout classification', async () => {
  const sentCache = new Map();
  let gmailSendCalls = 0;

  // 1. Verify mockAppsScriptDispatcher path receives idempotencyKey cleanly
  setMockAppsScriptDispatcher(async (payload) => {
    assert.strictEqual(payload.idempotencyKey, 'mock-key-1');
    return { success: true, id: 'mock-id-1', deduplicated: false, code: null, error: null };
  });
  try {
    const mockRes = await sendViaAppsScript({
      to: 'cust@example.org',
      subject: 'Mock Check',
      html: '<p>Hi</p>',
      text: 'Hi',
      idempotencyKey: 'mock-key-1',
    });
    assert.strictEqual(mockRes.success, true);
  } finally {
    setMockAppsScriptDispatcher(null);
  }

  // 2. Verify real sendViaAppsScript fetch() JSON parsing, 6h CacheService dedupe flag, & 15s timeout classification
  const originalFetch = globalThis.fetch;

  try {
    let mode = 'send';
    globalThis.fetch = async (_url, init) => {
      if (mode === 'timeout') {
        const err = new Error('The operation was aborted due to timeout');
        err.name = 'TimeoutError';
        throw err;
      }
      const parsed = JSON.parse(init.body);
      assert.ok(parsed.idempotencyKey, 'Apps Script POST body must include idempotencyKey');
      const cacheKey = `sent_${parsed.idempotencyKey}`;
      if (sentCache.has(cacheKey)) {
        return new Response(JSON.stringify({ success: true, deduplicated: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      sentCache.set(cacheKey, true);
      gmailSendCalls++;
      return new Response(JSON.stringify({ success: true, deduplicated: false }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    };

    if (env.appsScriptUrl) {
      const first = await sendViaAppsScript({
        to: 'cust@example.org',
        subject: 'Test',
        html: '<p>Hello</p>',
        text: 'Hello',
        idempotencyKey: 'outbox-job-123',
        from: 'bio26vault@gmail.com',
        replyTo: 'biovault26@gmail.com',
      });
      assert.strictEqual(first.success, true);
      assert.strictEqual(first.deduplicated, false);
      assert.strictEqual(gmailSendCalls, 1);

      // Simulated retry after read timeout where Apps Script CacheService already recorded key
      const second = await sendViaAppsScript({
        to: 'cust@example.org',
        subject: 'Test',
        html: '<p>Hello</p>',
        text: 'Hello',
        idempotencyKey: 'outbox-job-123',
        from: 'bio26vault@gmail.com',
        replyTo: 'biovault26@gmail.com',
      });
      assert.strictEqual(second.success, true);
      assert.strictEqual(second.deduplicated, true);
      assert.strictEqual(gmailSendCalls, 1, 'Simulated Apps Script CacheService prevents duplicate send');

      mode = 'timeout';
      const timedOut = await sendViaAppsScript({
        to: 'cust@example.org',
        subject: 'Timeout Test',
        html: '<p>Timeout</p>',
        text: 'Timeout',
        idempotencyKey: 'outbox-job-timeout',
      });
      assert.strictEqual(timedOut.success, false);
      assert.strictEqual(timedOut.code, 'APPS_SCRIPT_TIMEOUT');
      assert.strictEqual(classifyOutboxError(timedOut.code, timedOut.error), 'retryable');
    } else {
      // Fallback mock check if APPS_SCRIPT_URL is unset
      const unconf = await sendViaAppsScript({
        to: 'cust@example.org',
        subject: 'Unconf',
        html: '<p>Unconf</p>',
        idempotencyKey: 'outbox-job-unconf',
      });
      assert.strictEqual(unconf.code, 'APPS_SCRIPT_URL_UNAVAILABLE');
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});

await runMockedTest('M08. Worker graceful stop awaits active in-flight send and blocks new claims', async () => {
  let claimedCalls = 0;
  let releaseSend;
  const sendBarrier = new Promise((resolve) => {
    releaseSend = resolve;
  });

  const bId = new mongoose.Types.ObjectId();
  const MockOutbox = {
    findOneAndUpdate: () => ({
      lean: async () => {
        claimedCalls++;
        if (claimedCalls === 1) {
          return {
            _id: new mongoose.Types.ObjectId(),
            jobId: 'job-drain-1',
            entityType: 'Booking',
            entityId: bId,
            entityReference: 'BV-20261201-DRAIN',
            recipientRole: 'booking_admin',
            leaseVersion: 1,
            attemptCount: 1,
            maxAttempts: 8,
          };
        }
        return null;
      },
    }),
    updateOne: async () => ({ matchedCount: 1, modifiedCount: 1 }),
  };
  const MockBooking = {
    findById: () => ({
      lean: async () => ({
        _id: bId,
        bookingId: 'BV-20261201-DRAIN',
        customerName: 'Drain User',
        email: 'drain@test.org',
        phone: '9876543210',
        preferredDate: makeFutureDateStr(5),
        totalPrice: 1000,
        emailConsent: true,
        services: [],
      }),
    }),
    updateOne: async () => ({ matchedCount: 1, modifiedCount: 1 }),
  };

  let sendFinished = false;
  const worker = createOutboxWorker({
    workerId: 'drain-worker',
    EmailOutbox: MockOutbox,
    Booking: MockBooking,
    isDatabaseConnected: () => true,
    validateEmailConfig: () => ({ configured: true, provider: 'apps_script', hasNotificationRecipient: true }),
    adminNotificationEmail: 'bio26vault@gmail.com',
    emailFrom: 'bio26vault@gmail.com',
    emailReplyTo: 'biovault26@gmail.com',
    sweepIntervalMs: 60_000,
    sender: async () => {
      await sendBarrier;
      sendFinished = true;
      return { success: true, id: 'drained-1' };
    },
  });

  const drainPromise = worker.drainDueJobs();
  await new Promise((r) => setTimeout(r, 25));
  assert.strictEqual(worker.getActiveCount(), 1);

  const stopPromise = worker.stop({ timeoutMs: 2000 });
  assert.strictEqual(await worker.claimNextJob(), null, 'Stopping worker must refuse new claims');

  releaseSend();
  const stopResult = await stopPromise;
  await drainPromise;
  assert.strictEqual(sendFinished, true);
  assert.strictEqual(stopResult.drained, true);
  assert.strictEqual(stopResult.remainingActive, 0);
});

await runMockedTest('M09. Pre-send guard dead-letters expired or maxAttempts-exceeded jobs without calling sender', async () => {
  const bId = new mongoose.Types.ObjectId();
  let senderCalls = 0;
  let lastOutboxStatus = null;
  let lastParentStatus = null;

  const MockOutbox = {
    updateOne: async (_filter, update) => {
      lastOutboxStatus = update.$set?.status || null;
      return { matchedCount: 1, modifiedCount: 1 };
    },
  };
  const MockBooking = {
    updateOne: async (_filter, update) => {
      lastParentStatus = update.$set?.internalNotificationStatus || null;
      return { matchedCount: 1, modifiedCount: 1 };
    },
  };

  const guardWorker = createOutboxWorker({
    workerId: 'guard-worker-1',
    EmailOutbox: MockOutbox,
    Booking: MockBooking,
    isDatabaseConnected: () => true,
    validateEmailConfig: () => ({ configured: true, provider: 'apps_script', hasNotificationRecipient: true }),
    sender: async () => {
      senderCalls += 1;
      return { success: true, id: 'should-never-send' };
    },
  });

  const expiredRes = await guardWorker.processClaimedJob({
    _id: new mongoose.Types.ObjectId(),
    jobId: 'job-expired-guard',
    entityType: 'Booking',
    entityId: bId,
    entityReference: 'BV-20261201-EXP',
    recipientRole: 'booking_admin',
    leaseVersion: 1,
    attemptCount: 2,
    maxAttempts: 8,
    expiresAt: new Date(Date.now() - 10_000),
  });
  assert.strictEqual(expiredRes.outcome, 'dead');
  assert.strictEqual(expiredRes.code, 'OUTBOX_EXPIRED');
  assert.strictEqual(senderCalls, 0);
  assert.strictEqual(lastOutboxStatus, 'dead');
  assert.strictEqual(lastParentStatus, 'failed');

  const overAttemptRes = await guardWorker.processClaimedJob({
    _id: new mongoose.Types.ObjectId(),
    jobId: 'job-over-attempt',
    entityType: 'Booking',
    entityId: bId,
    entityReference: 'BV-20261201-MAX',
    recipientRole: 'booking_admin',
    leaseVersion: 2,
    attemptCount: 9,
    maxAttempts: 8,
    expiresAt: new Date(Date.now() + 3600_000),
  });
  assert.strictEqual(overAttemptRes.outcome, 'dead');
  assert.strictEqual(overAttemptRes.code, 'MAX_ATTEMPTS_EXCEEDED');
  assert.strictEqual(senderCalls, 0);
});

console.log('\n=== PART B: Real MongoDB Replica-Set Integration Tests (Isolated DB) ===');

if (!env.mongodbUri) {
  console.error('[FAIL] MONGODB_URI is not configured; cannot run replica-set integration suite.');
  process.exit(1);
}

await mongoose.connect(env.mongodbUri, {
  maxPoolSize: 10,
  minPoolSize: 0,
  serverSelectionTimeoutMS: 10000,
  family: 4,
});
const helloRes = await mongoose.connection.db.admin().command({ hello: 1 });
assert.ok(helloRes.setName, 'Replica set is required for transactional I-B3 verification');
console.log(`[info] Verified Replica Set topology: ${helloRes.setName} (maxWireVersion: ${helloRes.maxWireVersion})`);

const ISOLATED_TEST_DB = 'biovault_ib3_isolated_test';
const isoConn = mongoose.connection.useDb(ISOLATED_TEST_DB, { useCache: false });
await isoConn.dropDatabase();

const IsoBooking = isoConn.model('Booking', Booking.schema);
const IsoEnquiry = isoConn.model('Enquiry', Enquiry.schema);
const IsoIdempotency = isoConn.model('IdempotencyRecord', IdempotencyRecord.schema);
const IsoAbandoned = isoConn.model('AbandonedIdempotencyKey', AbandonedIdempotencyKey.schema);
const IsoEmailOutbox = isoConn.model('EmailOutbox', EmailOutbox.schema);
const IsoAuditLog = isoConn.model('AuditLog', AuditLog.schema);
const IsoService = isoConn.model('Service', Service.schema);
const IsoGuard = isoConn.model('Guard', Guard.schema);

const isoModels = {
  mongoose: { startSession: () => isoConn.startSession() },
  Booking: IsoBooking,
  Enquiry: IsoEnquiry,
  IdempotencyRecord: IsoIdempotency,
  AbandonedIdempotencyKey: IsoAbandoned,
  EmailOutbox: IsoEmailOutbox,
  Service: IsoService,
  Guard: IsoGuard,
};

let emailConfigEnabled = true;
const isoEmailConfigValidator = () =>
  emailConfigEnabled
    ? { configured: true, provider: 'apps_script', hasNotificationRecipient: true }
    : {
        configured: false,
        provider: 'none',
        hasNotificationRecipient: false,
        missing: ['EMAIL_PROVIDER_NOT_CONFIGURED'],
      };

let nudgeCount = 0;
let sentEmails = [];
let mockSendBehavior = async (params) => {
  sentEmails.push(params);
  return { success: true, id: `apps-script-${sentEmails.length}` };
};

// Setup in-memory session lookup so real csrfProtection & requireAdminAuth execute end-to-end
const testSessions = new Map();
const isoApp = express();
isoApp.use(express.json());

isoApp.use((req, _res, next) => {
  const sid = req.get('x-test-session-id');
  if (sid && testSessions.has(sid)) {
    req.session = testSessions.get(sid);
  }
  next();
});

const publicRouter = express.Router();
publicRouter.post('/bookings/idempotency/init', createInitIdempotencyHandler({ models: isoModels }));
publicRouter.post(
  '/bookings',
  createBookingHandler({
    models: isoModels,
    emailConfigValidator: isoEmailConfigValidator,
    outboxNudger: () => {
      nudgeCount++;
    },
  }),
);
publicRouter.post(
  '/enquiries',
  createEnquiryHandler({
    models: isoModels,
    emailConfigValidator: isoEmailConfigValidator,
    outboxNudger: () => {
      nudgeCount++;
    },
  }),
);
isoApp.use('/api', publicRouter);

const { listOutboxJobs, retryOutboxJob } = createAdminOutboxHandlers({
  models: {
    EmailOutbox: IsoEmailOutbox,
    Booking: IsoBooking,
    Enquiry: IsoEnquiry,
  },
  recordAuditEvent: async (evt) => {
    await IsoAuditLog.create({
      adminId: new mongoose.Types.ObjectId(),
      adminUsername: evt.adminUsername || 'admin',
      action: evt.action,
      resourceType: evt.resourceType || 'email_outbox',
      resourceId: evt.resourceId || '',
      summary: evt.summary || '',
      metadata: evt.metadata || {},
      success: evt.success !== false,
    });
  },
  outboxNudger: () => {
    nudgeCount++;
  },
});

const adminOutboxTestRouter = express.Router();
adminOutboxTestRouter.get('/', listOutboxJobs);
adminOutboxTestRouter.post('/:jobId/retry', retryOutboxJob);

isoApp.use('/api/admin', csrfProtection);
isoApp.use('/api/admin/email-outbox', requireAdminAuth, adminOutboxTestRouter);

const isoServer = http.createServer(isoApp);
await new Promise((resolve) => isoServer.listen(0, '127.0.0.1', resolve));
const isoBaseUrl = `http://127.0.0.1:${isoServer.address().port}/api`;

const [svcTest] = await IsoService.create([
  {
    name: 'Targeted Gene Sequencing',
    slug: 'targeted-gene-sequencing',
    category: 'Molecular & Genetic Analysis',
    price: 8500,
    priceStatus: 'confirmed',
    isActive: true,
  },
]);

function makeBookingPayload(overrides = {}) {
  return {
    customerName: 'Dr. Aarav Menon',
    email: 'aarav.menon@biolab.org',
    phone: '9876543210',
    organisation: 'National Bio Center',
    location: 'Hyderabad',
    services: [{ serviceId: svcTest._id.toString(), quantity: 1 }],
    sampleType: 'Blood Plasma',
    sampleDescription: 'EDTA tubes',
    additionalRequirements: 'None',
    preferredDate: makeFutureDateStr(15),
    emailConsent: true,
    whatsappConsent: false,
    ...overrides,
  };
}

async function initBookingKey() {
  const initRequestId = crypto.randomUUID();
  const recoveryToken = crypto.randomBytes(32).toString('base64url');
  const res = await fetch(`${isoBaseUrl}/bookings/idempotency/init`, {
    method: 'POST',
    headers: {
      'X-Init-Request-Id': initRequestId,
      'X-Recovery-Token': recoveryToken,
    },
  });
  assert.ok(res.status === 200 || res.status === 201, `Expected 200/201 from /init, got ${res.status}`);
  const data = await res.json();
  return { idempotencyKey: data.idempotencyKey, recoveryToken };
}

function makeWorker(workerId, overrides = {}) {
  return createOutboxWorker({
    workerId,
    EmailOutbox: IsoEmailOutbox,
    Booking: IsoBooking,
    Enquiry: IsoEnquiry,
    isDatabaseConnected: () => true,
    validateEmailConfig: isoEmailConfigValidator,
    adminNotificationEmail: 'bio26vault@gmail.com',
    emailFrom: 'bio26vault@gmail.com',
    emailReplyTo: 'biovault26@gmail.com',
    sender: (params) => mockSendBehavior(params),
    ...overrides,
  });
}

try {
  await runRealTest('R01. Index migration creates all 5 outbox indexes, reruns safely, and refuses duplicate conflicts', async () => {
    const MIG_TEST_DB = 'biovault_ib3_mig_test';
    const migConn = mongoose.connection.useDb(MIG_TEST_DB, { useCache: false });
    await migConn.dropDatabase();

    try {
      const dryRes = await runIb3IndexMigration(migConn.db, { dryRun: true });
      assert.strictEqual(dryRes.ok, true);

      const applyRes = await runIb3IndexMigration(migConn.db, { dryRun: false });
      assert.strictEqual(applyRes.ok, true);
      assert.strictEqual(applyRes.created.length, 5);
      assert.strictEqual(applyRes.verified.every((v) => v.present), true);

      const rerunRes = await runIb3IndexMigration(migConn.db, { dryRun: false });
      assert.strictEqual(rerunRes.ok, true);
      assert.strictEqual(rerunRes.created.length, 0);
    } finally {
      await migConn.dropDatabase();
    }

    // Ensure IB2/IB3 indexes exist on main isolated test DB too
    await runIb3IndexMigration(isoConn.db, { dryRun: false });
    await Promise.all([
      IsoBooking.createIndexes(),
      IsoIdempotency.createIndexes(),
      IsoEmailOutbox.createIndexes(),
    ]);

    // Isolated conflict test DB
    const CONFLICT_DB = 'biovault_ib3_conflict_test';
    const conflictConn = mongoose.connection.useDb(CONFLICT_DB, { useCache: false });
    await conflictConn.dropDatabase();
    try {
      await conflictConn.db.collection('email_outbox').insertMany([
        { jobId: 'dup-job', dedupeKey: 'dup-dedupe' },
        { jobId: 'dup-job', dedupeKey: 'dup-dedupe' },
      ]);
      const dryConflict = await runIb3IndexMigration(conflictConn.db, { dryRun: true });
      assert.strictEqual(dryConflict.ok, false);
      assert.strictEqual(dryConflict.conflicts.length, 2);

      const applyConflict = await runIb3IndexMigration(conflictConn.db, { dryRun: false });
      assert.strictEqual(applyConflict.ok, false);
      assert.strictEqual(applyConflict.created.length, 0);
      assert.strictEqual(await conflictConn.db.collection('email_outbox').countDocuments({}), 2);
    } finally {
      await conflictConn.dropDatabase();
    }
  });

  await runRealTest('R02. Atomic Booking + outbox creation (consent ON -> 2 jobs, consent validation 400, unconfigured -> 0 jobs)', async () => {
    const k1 = await initBookingKey();
    const beforeNudge = nudgeCount;
    const res1 = await fetch(`${isoBaseUrl}/bookings`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': k1.idempotencyKey,
        'X-Recovery-Token': k1.recoveryToken,
      },
      body: JSON.stringify(makeBookingPayload({ emailConsent: true })),
    });
    assert.strictEqual(res1.status, 201);
    const b1 = await res1.json();
    const b1Doc = await IsoBooking.findOne({ bookingId: b1.booking.bookingId }).lean();
    assert.ok(b1Doc);
    assert.strictEqual(b1Doc.emailNotificationStatus, 'pending');
    assert.strictEqual(b1Doc.internalNotificationStatus, 'pending');
    assert.strictEqual(nudgeCount, beforeNudge + 1, 'Controller must nudge worker strictly after commit');

    const jobs1 = await IsoEmailOutbox.find({ entityReference: b1.booking.bookingId }).lean();
    assert.strictEqual(jobs1.length, 2);
    assert.deepStrictEqual(
      jobs1.map((j) => j.jobType).sort(),
      ['booking_admin_notification', 'booking_customer_confirmation'],
    );
    assert.ok(jobs1.every((j) => j.status === 'pending' && j.maxAttempts === 8));

    // Consent OFF booking -> HTTP 400 validation enforced cleanly, 0 jobs created
    const k2 = await initBookingKey();
    const res2 = await fetch(`${isoBaseUrl}/bookings`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': k2.idempotencyKey,
        'X-Recovery-Token': k2.recoveryToken,
      },
      body: JSON.stringify(makeBookingPayload({ emailConsent: false })),
    });
    assert.strictEqual(res2.status, 400);

    // Unconfigured email -> not_configured & zero outbox jobs
    emailConfigEnabled = false;
    try {
      const k3 = await initBookingKey();
      const res3 = await fetch(`${isoBaseUrl}/bookings`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': k3.idempotencyKey,
          'X-Recovery-Token': k3.recoveryToken,
        },
        body: JSON.stringify(makeBookingPayload({ emailConsent: true })),
      });
      assert.strictEqual(res3.status, 201);
      const b3 = await res3.json();
      const b3Doc = await IsoBooking.findOne({ bookingId: b3.booking.bookingId }).lean();
      assert.strictEqual(b3Doc.emailNotificationStatus, 'not_configured');
      assert.strictEqual(b3Doc.internalNotificationStatus, 'not_configured');
      assert.strictEqual(await IsoEmailOutbox.countDocuments({ entityReference: b3.booking.bookingId }), 0);
    } finally {
      emailConfigEnabled = true;
    }
  });

  await runRealTest('R03. Simulated outbox insert failure rolls back entire Booking transaction cleanly', async () => {
    const k = await initBookingKey();
    const beforeOutboxCount = await IsoEmailOutbox.countDocuments({});
    const failingOutboxModel = {
      create: async () => {
        throw new Error('SIMULATED_OUTBOX_TX_FAILURE');
      },
    };
    const faultyBookingHandler = createBookingHandler({
      models: { ...isoModels, EmailOutbox: failingOutboxModel },
      emailConfigValidator: isoEmailConfigValidator,
      outboxNudger: () => {},
    });

    const errApp = express();
    errApp.use(express.json());
    errApp.post('/bookings', faultyBookingHandler);
    errApp.use((err, _req, res, _next) => {
      res.status(500).json({ error: { message: err.message } });
    });
    const srv = http.createServer(errApp);
    await new Promise((r) => srv.listen(0, '127.0.0.1', r));
    try {
      const resp = await fetch(`http://127.0.0.1:${srv.address().port}/bookings`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': k.idempotencyKey,
          'X-Recovery-Token': k.recoveryToken,
        },
        body: JSON.stringify(makeBookingPayload({ customerName: 'Rollback Check User' })),
      });
      assert.ok(resp.status === 500 || resp.status === 503, `Expected 500/503, got ${resp.status}`);
      assert.strictEqual(await IsoBooking.countDocuments({ idempotencyKey: k.idempotencyKey }), 0);
      assert.strictEqual(await IsoEmailOutbox.countDocuments({}), beforeOutboxCount, 'No orphaned outbox rows created on tx abort');
      const rec = await IsoIdempotency.findOne({ key: k.idempotencyKey }).lean();
      assert.strictEqual(rec.status, 'in_progress', 'Aborted transaction must leave IdempotencyRecord in_progress');
    } finally {
      srv.close();
    }
  });

  await runRealTest('R04. Idempotent Booking replay & concurrent same-key POSTs produce strictly 1 set of outbox jobs', async () => {
    const k = await initBookingKey();
    const payload = makeBookingPayload({ customerName: 'Concurrent Replay User' });
    const [r1, r2] = await Promise.all([
      fetch(`${isoBaseUrl}/bookings`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': k.idempotencyKey,
          'X-Recovery-Token': k.recoveryToken,
        },
        body: JSON.stringify(payload),
      }),
      fetch(`${isoBaseUrl}/bookings`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': k.idempotencyKey,
          'X-Recovery-Token': k.recoveryToken,
        },
        body: JSON.stringify(payload),
      }),
    ]);

    const bookingDoc = await IsoBooking.findOne({ idempotencyKey: k.idempotencyKey }).lean();
    assert.ok(bookingDoc);

    // Explicit sequential replay
    const r3 = await fetch(`${isoBaseUrl}/bookings`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': k.idempotencyKey,
        'X-Recovery-Token': k.recoveryToken,
      },
      body: JSON.stringify(payload),
    });
    assert.strictEqual(r3.status, 200);
    assert.strictEqual(r3.headers.get('x-idempotent-replay'), 'true');
    assert.strictEqual(await IsoEmailOutbox.countDocuments({ entityReference: bookingDoc.bookingId }), 2);

    // Also verify unique dedupeKey index rejects duplicate insert at DB level
    let dupRejected = false;
    try {
      await IsoEmailOutbox.create({
        jobId: crypto.randomUUID(),
        dedupeKey: `booking_admin_notification:Booking:${bookingDoc.bookingId}`,
        jobType: 'booking_admin_notification',
        entityType: 'Booking',
        entityId: bookingDoc._id,
        entityReference: bookingDoc.bookingId,
        recipientRole: 'booking_admin',
        nextRetryAt: new Date(),
        expiresAt: new Date(Date.now() + 3600_000),
      });
    } catch (err) {
      if (err?.code === 11000) dupRejected = true;
    }
    assert.strictEqual(dupRejected, true, 'Unique dedupeKey index must block duplicate outbox job creation');
  });

  await runRealTest('R05. Atomic Contact Enquiry commits outbox job, rolls back cleanly on outbox failure, & supports unconfigured fallback', async () => {
    const res1 = await fetch(`${isoBaseUrl}/enquiries`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Dr. Meera Krishnan',
        email: 'meera.k@institute.org',
        phone: '9876501234',
        institution: 'CSIR Lab',
        subject: 'Bulk Assay Quote',
        message: 'Looking for quote details on 50 samples.',
      }),
    });
    assert.strictEqual(res1.status, 201);
    const e1 = await res1.json();
    assert.ok(e1.enquiryReference);
    const enq1Doc = await IsoEnquiry.findOne({ enquiryReference: e1.enquiryReference }).lean();
    assert.strictEqual(enq1Doc.notificationStatus, 'pending');
    const enqJobs = await IsoEmailOutbox.find({ entityReference: e1.enquiryReference }).lean();
    assert.strictEqual(enqJobs.length, 1);
    assert.strictEqual(enqJobs[0].jobType, 'enquiry_admin_notification');
    assert.strictEqual(enqJobs[0].recipientRole, 'enquiry_admin');

    // Rollback on outbox insert failure inside enquiry transaction
    const failingEnqHandler = createEnquiryHandler({
      models: {
        ...isoModels,
        EmailOutbox: {
          create: async () => {
            throw new Error('SIMULATED_ENQ_OUTBOX_FAIL');
          },
        },
      },
      emailConfigValidator: isoEmailConfigValidator,
      outboxNudger: () => {},
    });
    const enqErrApp = express();
    enqErrApp.use(express.json());
    enqErrApp.post('/enquiries', failingEnqHandler);
    enqErrApp.use((err, _req, res, _next) => res.status(500).json({ error: { message: err.message } }));
    const srv = http.createServer(enqErrApp);
    await new Promise((r) => srv.listen(0, '127.0.0.1', r));
    try {
      const respFail = await fetch(`http://127.0.0.1:${srv.address().port}/enquiries`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: 'Rollback Enquiry',
          email: 'rollback.enq@institute.org',
          phone: '9876509999',
          subject: 'Rollback Test',
          message: 'Should abort both enquiry and outbox.',
        }),
      });
      assert.strictEqual(respFail.status, 500);
      assert.strictEqual(await IsoEnquiry.countDocuments({ email: 'rollback.enq@institute.org' }), 0);
    } finally {
      srv.close();
    }

    // Unconfigured email fallback -> saves enquiry with notificationStatus 'not_configured', 0 jobs
    emailConfigEnabled = false;
    try {
      const resUnconf = await fetch(`${isoBaseUrl}/enquiries`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: 'Unconfigured Enquiry',
          email: 'unconf.enq@institute.org',
          phone: '9876508888',
          subject: 'Unconfigured Fallback',
          message: 'Still saves enquiry when email is unconfigured.',
        }),
      });
      assert.strictEqual(resUnconf.status, 201);
      const eu = await resUnconf.json();
      assert.ok(eu.enquiryReference);
      const enqUnconfDoc = await IsoEnquiry.findOne({ enquiryReference: eu.enquiryReference }).lean();
      assert.strictEqual(enqUnconfDoc.notificationStatus, 'not_configured');
      assert.strictEqual(await IsoEmailOutbox.countDocuments({ entityReference: eu.enquiryReference }), 0);
    } finally {
      emailConfigEnabled = true;
    }
  });

  await runRealTest('R06. Two competing workers racing on same due jobs never claim or deliver the same job twice', async () => {
    sentEmails = [];
    const expectedPending = await IsoEmailOutbox.countDocuments({ status: 'pending' });
    assert.ok(expectedPending >= 4);

    const workerAlpha = makeWorker('worker-alpha');
    const workerBeta = makeWorker('worker-beta');

    const [pA, pB] = await Promise.all([workerAlpha.drainDueJobs(), workerBeta.drainDueJobs()]);
    assert.strictEqual(pA + pB, expectedPending);
    assert.strictEqual(sentEmails.length, expectedPending);

    // Every job now 'sent' with zero leftover due jobs
    assert.strictEqual(await IsoEmailOutbox.countDocuments({ status: 'sent' }), expectedPending);
    assert.strictEqual(await IsoEmailOutbox.countDocuments({ status: { $in: ['pending', 'retry', 'processing'] } }), 0);
  });

  await runRealTest('R07. Expired processing lease is reclaimed cleanly and delayed stale worker is fenced out in MongoDB', async () => {
    const k = await initBookingKey();
    const res = await fetch(`${isoBaseUrl}/bookings`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': k.idempotencyKey,
        'X-Recovery-Token': k.recoveryToken,
      },
      body: JSON.stringify(makeBookingPayload({ emailConsent: true })),
    });
    assert.strictEqual(res.status, 201);
    const { booking } = await res.json();

    // Crash Worker 1 holds expired lease on first claimed job
    let releaseSlowSend;
    const slowBarrier = new Promise((r) => {
      releaseSlowSend = r;
    });
    const workerCrash = makeWorker('worker-crashed', {
      leaseDurationMs: 50,
      sender: async () => {
        await slowBarrier;
        return { success: true, id: 'stale-late-id' };
      },
    });
    const workerHealthy = makeWorker('worker-healthy');

    const claimed = await workerCrash.claimNextJob();
    assert.ok(claimed);
    assert.strictEqual(claimed.leaseOwner, 'worker-crashed');
    assert.strictEqual(claimed.leaseVersion, 1);

    // Simulate workerCrash still running after lease expiry while workerHealthy sweeps
    const slowInFlight = workerCrash.processClaimedJob(claimed);
    await new Promise((r) => setTimeout(r, 80));

    sentEmails = [];
    const reclaimedCount = await workerHealthy.drainDueJobs();
    assert.strictEqual(reclaimedCount, 2);
    assert.strictEqual(sentEmails.length, 2);

    // Now release the old crashed worker - must be fenced out cleanly
    releaseSlowSend();
    const staleOutcome = await slowInFlight;
    assert.strictEqual(staleOutcome.outcome, 'fenced');

    const finalJob = await IsoEmailOutbox.findById(claimed._id).lean();
    assert.strictEqual(finalJob.status, 'sent');
    assert.strictEqual(finalJob.leaseVersion, 2);
    assert.ok(!String(finalJob.providerMessageId).includes('stale-late-id'));

    const finalBooking = await IsoBooking.findOne({ bookingId: booking.bookingId }).lean();
    assert.strictEqual(finalBooking.emailNotificationStatus, 'sent');
    assert.strictEqual(finalBooking.internalNotificationStatus, 'sent');
  });

  await runRealTest('R08. Restart recovery sweep processes leftover pending/due retry jobs & syncs Booking/Enquiry status', async () => {
    const k = await initBookingKey();
    const res = await fetch(`${isoBaseUrl}/bookings`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': k.idempotencyKey,
        'X-Recovery-Token': k.recoveryToken,
      },
      body: JSON.stringify(makeBookingPayload({ emailConsent: true })),
    });
    assert.strictEqual(res.status, 201);
    const { booking } = await res.json();

    // Simulate process restart starting worker
    sentEmails = [];
    const restartWorker = makeWorker('worker-restarted', { sweepIntervalMs: 60_000 });
    restartWorker.start();
    const deadline = Date.now() + 8000;
    while (Date.now() < deadline) {
      const remaining = await IsoEmailOutbox.countDocuments({
        entityReference: booking.bookingId,
        status: { $ne: 'sent' },
      });
      if (remaining === 0) break;
      await new Promise((r) => setTimeout(r, 100));
    }
    await restartWorker.stop({ timeoutMs: 2000 });

    const updatedBooking = await IsoBooking.findOne({ bookingId: booking.bookingId }).lean();
    assert.strictEqual(updatedBooking.emailNotificationStatus, 'sent');
    assert.strictEqual(updatedBooking.internalNotificationStatus, 'sent');
    assert.ok(updatedBooking.customerEmailSentAt instanceof Date);
    assert.ok(updatedBooking.adminEmailSentAt instanceof Date);

    const firstEnq = await IsoEnquiry.findOne({}).lean();
    assert.strictEqual(firstEnq.notificationStatus, 'sent');
    assert.ok(firstEnq.notificationSentAt instanceof Date);
  });

  await runRealTest('R09. Transient failures retry & dead-letter at maxAttempts (8); permanent failure dead-letters immediately & syncs parent', async () => {
    const k = await initBookingKey();
    const res = await fetch(`${isoBaseUrl}/bookings`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': k.idempotencyKey,
        'X-Recovery-Token': k.recoveryToken,
      },
      body: JSON.stringify(makeBookingPayload({ emailConsent: true })),
    });
    assert.strictEqual(res.status, 201);
    const { booking } = await res.json();

    const custJob = await IsoEmailOutbox.findOne({
      entityReference: booking.bookingId,
      recipientRole: 'customer',
    }).lean();
    const admJob = await IsoEmailOutbox.findOne({
      entityReference: booking.bookingId,
      recipientRole: 'booking_admin',
    }).lean();

    // Force customer job to permanent error & admin job to attempt 7 -> next transient failure hits attempt 8 -> dead
    await IsoEmailOutbox.updateOne(
      { _id: admJob._id },
      { $set: { attemptCount: 7, nextRetryAt: new Date(Date.now() - 1000) } },
    );

    const workerFail = makeWorker('worker-fail-test', {
      sender: async (params) => {
        if (params.idempotencyKey === custJob.jobId) {
          return { success: false, code: 'INVALID_RECIPIENT', error: '550 User unknown' };
        }
        return { success: false, code: 'HTTP_503', error: 'Upstream unavailable' };
      },
    });
    await workerFail.drainDueJobs();

    const custAfter = await IsoEmailOutbox.findById(custJob._id).lean();
    const admAfter = await IsoEmailOutbox.findById(admJob._id).lean();
    assert.strictEqual(custAfter.status, 'dead');
    assert.strictEqual(custAfter.lastErrorCode, 'INVALID_RECIPIENT');
    assert.strictEqual(admAfter.status, 'dead');
    assert.strictEqual(admAfter.attemptCount, 8);
    assert.strictEqual(admAfter.lastErrorCode, 'HTTP_503');

    const bAfter = await IsoBooking.findOne({ bookingId: booking.bookingId }).lean();
    assert.strictEqual(bAfter.emailNotificationStatus, 'failed');
    assert.strictEqual(bAfter.customerEmailErrorCode, 'INVALID_RECIPIENT');
    assert.strictEqual(bAfter.internalNotificationStatus, 'failed');
    assert.strictEqual(bAfter.adminEmailErrorCode, 'HTTP_503');
  });

  await runRealTest('R10. Admin API auth/CSRF, PII-free list, sent-job guard, superadmin force retry, AuditLog & redelivery', async () => {
    const adminSid = 'sess-admin-1';
    const superSid = 'sess-super-1';
    testSessions.set(adminSid, { adminId: 'adm1', adminUsername: 'operator1', adminRole: 'admin', csrfToken: 'csrf-adm' });
    testSessions.set(superSid, { adminId: 'sup1', adminUsername: 'founder1', adminRole: 'superadmin', csrfToken: 'csrf-sup' });

    // Unauthenticated rejected (401)
    const unauth = await fetch(`${isoBaseUrl}/admin/email-outbox`);
    assert.strictEqual(unauth.status, 401);

    // Authenticated GET list has zero PII
    const listRes = await fetch(`${isoBaseUrl}/admin/email-outbox?status=dead`, {
      headers: { 'x-test-session-id': adminSid },
    });
    assert.strictEqual(listRes.status, 200);
    const listData = await listRes.json();
    assert.ok(listData.jobs.length >= 2);
    const rawListText = JSON.stringify(listData);
    assert.ok(!rawListText.includes('aarav.menon@biolab.org'), 'Outbox API must never expose customer email');
    assert.ok(!rawListText.includes('9876543210'), 'Outbox API must never expose customer phone');
    assert.ok(!rawListText.includes('dedupeKey'), 'Serialized response omits internal keys unnecessarily or keeps clean DTO');

    const deadJob = listData.jobs[0];

    // Missing CSRF token on POST retry rejected (403)
    const noCsrf = await fetch(`${isoBaseUrl}/admin/email-outbox/${deadJob.jobId}/retry`, {
      method: 'POST',
      headers: { 'x-test-session-id': adminSid, 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.strictEqual(noCsrf.status, 403);

    // Valid manual retry by admin succeeds on dead job, updates parent status -> 'pending', logs AuditLog
    const manualRetry = await fetch(`${isoBaseUrl}/admin/email-outbox/${deadJob.jobId}/retry`, {
      method: 'POST',
      headers: {
        'x-test-session-id': adminSid,
        'x-csrf-token': 'csrf-adm',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({}),
    });
    assert.strictEqual(manualRetry.status, 200);
    const retriedData = await manualRetry.json();
    assert.strictEqual(retriedData.job.status, 'pending');
    assert.strictEqual(retriedData.job.manualRetryCount, 1);

    // Deliver the retried job
    mockSendBehavior = async (params) => {
      sentEmails.push(params);
      return { success: true, id: `redeliv-${sentEmails.length}` };
    };
    const wRedeliv = makeWorker('worker-admin-retry');
    await wRedeliv.drainDueJobs();
    const sentJob = await IsoEmailOutbox.findOne({ jobId: deadJob.jobId }).lean();
    assert.strictEqual(sentJob.status, 'sent');

    // Retrying a SENT job without force -> 409 JOB_ALREADY_SENT
    const blockedSent = await fetch(`${isoBaseUrl}/admin/email-outbox/${deadJob.jobId}/retry`, {
      method: 'POST',
      headers: {
        'x-test-session-id': superSid,
        'x-csrf-token': 'csrf-sup',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({}),
    });
    assert.strictEqual(blockedSent.status, 409);
    assert.strictEqual((await blockedSent.json()).error.code, 'JOB_ALREADY_SENT');

    // Regular admin attempting force: true -> 403 FORCE_RETRY_FORBIDDEN
    const forbiddenForce = await fetch(`${isoBaseUrl}/admin/email-outbox/${deadJob.jobId}/retry`, {
      method: 'POST',
      headers: {
        'x-test-session-id': adminSid,
        'x-csrf-token': 'csrf-adm',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ force: true }),
    });
    assert.strictEqual(forbiddenForce.status, 403);
    assert.strictEqual((await forbiddenForce.json()).error.code, 'FORCE_RETRY_FORBIDDEN');

    // Superadmin force: true -> 200 + EMAIL_OUTBOX_FORCE_RETRY audit log
    const superForce = await fetch(`${isoBaseUrl}/admin/email-outbox/${deadJob.jobId}/retry`, {
      method: 'POST',
      headers: {
        'x-test-session-id': superSid,
        'x-csrf-token': 'csrf-sup',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ force: true }),
    });
    assert.strictEqual(superForce.status, 200);

    // Processing job guard -> 409 JOB_IN_FLIGHT
    await IsoEmailOutbox.updateOne({ jobId: deadJob.jobId }, { $set: { status: 'processing' } });
    const inFlightRes = await fetch(`${isoBaseUrl}/admin/email-outbox/${deadJob.jobId}/retry`, {
      method: 'POST',
      headers: {
        'x-test-session-id': superSid,
        'x-csrf-token': 'csrf-sup',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({}),
    });
    assert.strictEqual(inFlightRes.status, 409);
    assert.strictEqual((await inFlightRes.json()).error.code, 'JOB_IN_FLIGHT');

    const auditActions = (await IsoAuditLog.find({ resourceId: deadJob.jobId }).lean()).map((a) => a.action);
    assert.ok(auditActions.includes('EMAIL_OUTBOX_MANUAL_RETRY'));
    assert.ok(auditActions.includes('EMAIL_OUTBOX_FORCE_RETRY'));
  });

  await runRealTest('R11. Repeated worker crashes never bypass maxAttempts or 72h expiry and transition parent to failed', async () => {
    const k = await initBookingKey();
    const res = await fetch(`${isoBaseUrl}/bookings`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': k.idempotencyKey,
        'X-Recovery-Token': k.recoveryToken,
      },
      body: JSON.stringify(makeBookingPayload({ emailConsent: true })),
    });
    assert.strictEqual(res.status, 201);
    const { booking } = await res.json();

    const jobs = await IsoEmailOutbox.find({ entityReference: booking.bookingId }).lean();
    assert.strictEqual(jobs.length, 2);
    const custJob = jobs.find((j) => j.recipientRole === 'customer');
    const admJob = jobs.find((j) => j.recipientRole === 'booking_admin');

    // Scenario A: Repeated worker crashes hit maxAttempts (set maxAttempts=3, simulate 3 crashes)
    await IsoEmailOutbox.updateOne(
      { _id: custJob._id },
      { $set: { maxAttempts: 3, attemptCount: 0 } },
    );

    // Scenario B: Expired past 72h while sitting in stale processing / retry
    await IsoEmailOutbox.updateOne(
      { _id: admJob._id },
      {
        $set: {
          status: 'processing',
          leaseOwner: 'crashed-before-expiry',
          leaseVersion: 2,
          leaseExpiresAt: new Date(Date.now() - 5000),
          expiresAt: new Date(Date.now() - 1000),
          attemptCount: 1,
        },
      },
    );

    // Pause admJob outside due window? No, test it is immediately reaped as dead without sending!
    let crashReclaimSends = [];
    for (let crashIdx = 1; crashIdx <= 4; crashIdx++) {
      const crashWorker = makeWorker(`crash-sim-${crashIdx}`, {
        leaseDurationMs: 20,
        sender: async (params) => {
          crashReclaimSends.push(params.idempotencyKey);
          return { success: true, id: 'unexpected-send' };
        },
      });
      const claimed = await crashWorker.claimNextJob();
      if (crashIdx <= 3) {
        assert.ok(claimed, `Crash #${crashIdx} should claim customer job up to maxAttempts=3`);
        assert.strictEqual(claimed.jobId, custJob.jobId);
        assert.strictEqual(claimed.attemptCount, crashIdx);
        // Simulate hard process crash right after claim (before completion/failure write); wait for lease expiry
        await new Promise((r) => setTimeout(r, 35));
      } else {
        // Crash #4 recovery MUST NOT claim custJob again or exceed maxAttempts=3
        assert.strictEqual(claimed, null, '4th recovery must NOT claim exhausted crashed job');
      }
    }

    assert.strictEqual(crashReclaimSends.length, 0, 'No sends executed on expired or crash-exhausted jobs');

    const custFinal = await IsoEmailOutbox.findById(custJob._id).lean();
    assert.strictEqual(custFinal.status, 'dead');
    assert.strictEqual(custFinal.attemptCount, 3, 'attemptCount must remain capped at maxAttempts (3)');
    assert.strictEqual(custFinal.lastErrorCode, 'MAX_ATTEMPTS_EXCEEDED');

    const admFinal = await IsoEmailOutbox.findById(admJob._id).lean();
    assert.strictEqual(admFinal.status, 'dead');
    assert.strictEqual(admFinal.attemptCount, 1);
    assert.strictEqual(admFinal.lastErrorCode, 'OUTBOX_EXPIRED');

    const bFinal = await IsoBooking.findOne({ bookingId: booking.bookingId }).lean();
    assert.strictEqual(bFinal.emailNotificationStatus, 'failed');
    assert.strictEqual(bFinal.customerEmailErrorCode, 'MAX_ATTEMPTS_EXCEEDED');
    assert.strictEqual(bFinal.internalNotificationStatus, 'failed');
    assert.strictEqual(bFinal.adminEmailErrorCode, 'OUTBOX_EXPIRED');
  });
} finally {
  isoServer.close();
  await isoConn.dropDatabase();
  await mongoose.disconnect();
}

console.log('\n' + '='.repeat(78));
console.log(`MOCKED UNIT/FAULT TESTS : ${mockedPasses} passed, ${mockedFailures} failed`);
console.log(
  `REAL REPLICA-SET TESTS  : ${realDbPasses} passed, ${realDbFailures} failed (isolated DB '${ISOLATED_TEST_DB}' dropped)`,
);
console.log('='.repeat(78));

if (mockedFailures > 0 || realDbFailures > 0) {
  process.exit(1);
}
process.exit(0);
