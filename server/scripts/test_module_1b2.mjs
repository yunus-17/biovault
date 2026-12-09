/**
 * BIOVAULT — Module I-B2 Comprehensive Verification Suite
 *
 * Explicitly separates:
 *   PART A — Unit & Mocked Fault-Injection Tests (No live DB required; tests deterministic logic,
 *            canonicalization, cryptography, client recovery state machine, and forced tx faults).
 *   PART B — Real MongoDB Replica-Set Integration Tests (Runs inside isolated test DB
 *            `biovault_ib2_isolated_test`; NEVER touches the live/main `test` database.
 *            Verifies real ACID multi-document transactions, WiredTiger WriteConflicts,
 *            E11000 races, sparse/unique/TTL indexes, HTTP handlers, and rate limiters).
 *
 * Zero real emails sent. Zero live production/main DB mutations.
 */

import assert from 'node:assert';
import crypto from 'node:crypto';
import http from 'node:http';
import express from 'express';
import rateLimit from 'express-rate-limit';
import mongoose from 'mongoose';

import { env } from '../src/config/env.js';
import {
  buildCanonicalBookingPayload,
  canonicalizeValue,
  computeCanonicalBookingFingerprint,
  normalizeBookingServices,
} from '../src/utils/fingerprint.js';
import {
  deriveVersionedReceiptToken,
  generateReceiptTokenPair,
  hashToken,
  verifyTokenHash,
} from '../src/utils/tokenUtils.js';
import {
  abandonIdempotencySession,
  acquireBookingLease,
  commitBookingWithTransaction,
  getIdempotencyStatus,
  initIdempotencySession,
} from '../src/services/bookingIdempotencyService.js';
import {
  createAbandonIdempotencyHandler,
  createBookingHandler,
  createGetIdempotencyStatusHandler,
  createInitIdempotencyHandler,
  downloadBookingQuotationPdf,
  getBookingReceipt,
} from '../src/controllers/booking.controller.js';
import { runIb2IndexMigration } from './migrate_ib2_indexes.mjs';

import Booking from '../src/models/Booking.js';
import IdempotencyRecord from '../src/models/IdempotencyRecord.js';
import AbandonedIdempotencyKey from '../src/models/AbandonedIdempotencyKey.js';
import EmailOutbox from '../src/models/EmailOutbox.js';
import Service from '../src/models/Service.js';
import Guard from '../src/models/Guard.js';
import { createOutboxWorker } from '../src/services/email/emailOutboxWorker.js';

import {
  abandonAndClearSession,
  classifySubmissionError,
  clearIdempotencySession,
  ensureInitializedSession,
  generateRecoveryToken,
  generateUuidV4,
  markSessionSubmittedUncertain,
  pollIdempotencyStatus,
  readStoredSession,
  resetInFlightInitForTest,
  writeStoredSession,
} from '../../client/src/services/idempotencySession.js';
import {
  extractAndSanitizeReceiptToken,
  removeTabReceiptToken,
} from '../../client/src/utils/receiptUrlHelper.js';

let mockedPasses = 0;
let mockedFailures = 0;
let realDbPasses = 0;
let realDbFailures = 0;

function passMocked(label) {
  mockedPasses++;
  console.log(`[PASS][MOCKED] ${label}`);
}

function failMocked(label, err) {
  mockedFailures++;
  console.error(`[FAIL][MOCKED] ${label}`);
  console.error(err);
}

function passReal(label) {
  realDbPasses++;
  console.log(`[PASS][REPLICA-SET] ${label}`);
}

function failReal(label, err) {
  realDbFailures++;
  console.error(`[FAIL][REPLICA-SET] ${label}`);
  console.error(err);
}

async function runMockedTest(label, fn) {
  try {
    await fn();
    passMocked(label);
  } catch (err) {
    failMocked(label, err);
  }
}

async function runRealTest(label, fn) {
  try {
    await fn();
    passReal(label);
  } catch (err) {
    failReal(label, err);
  }
}

function createMemoryStorage() {
  const store = new Map();
  return {
    get length() {
      return store.size;
    },
    key: (i) => Array.from(store.keys())[i] ?? null,
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    _rawMap: store,
  };
}

function makeFutureDateStr(daysAhead = 10) {
  const d = new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

console.log('='.repeat(78));
console.log('BIOVAULT Module I-B2: Idempotency, Transaction Ordering & Receipt Verification');
console.log('='.repeat(78));

// =============================================================================
// PART A: UNIT & MOCKED FAULT-INJECTION TESTS (NO DATABASE WRITES)
// =============================================================================
console.log('\n=== PART A: Unit & Mocked Fault-Injection Tests ===');

await runMockedTest('T01. Canonical recursive serialization sorts deeply nested keys deterministically', async () => {
  const a = canonicalizeValue({ z: { b: 2, a: 1 }, a: '  Hello  ' });
  const b = canonicalizeValue({ a: 'Hello', z: { a: 1, b: 2 } });
  assert.strictEqual(JSON.stringify(a), JSON.stringify(b));
});

await runMockedTest('T02. Duplicate service IDs are deterministically aggregated and sorted', async () => {
  const idA = new mongoose.Types.ObjectId().toString();
  const idB = new mongoose.Types.ObjectId().toString();

  const fp1 = computeCanonicalBookingFingerprint({
    customerName: 'Dr. Alice',
    email: 'ALICE@LAB.ORG ',
    phone: '9876543210',
    sampleType: 'Blood Plasma',
    preferredDate: '2026-12-20',
    preferredTime: '10:00',
    emailConsent: true,
    services: [
      { serviceId: idB, quantity: 1 },
      { serviceId: idA, quantity: 2 },
      { serviceId: idA, quantity: 3 },
    ],
  });

  const fp2 = computeCanonicalBookingFingerprint({
    customerName: 'Dr. Alice',
    email: 'alice@lab.org',
    phone: '9876543210',
    sampleType: 'Blood Plasma',
    preferredDate: '2026-12-20',
    preferredTime: '10:00',
    emailConsent: true,
    services: [
      { serviceId: idA, quantity: 5 },
      { serviceId: idB, quantity: 1 },
    ],
  });

  assert.strictEqual(fp1, fp2);

  const fpDifferentQty = computeCanonicalBookingFingerprint({
    customerName: 'Dr. Alice',
    email: 'alice@lab.org',
    phone: '9876543210',
    sampleType: 'Blood Plasma',
    preferredDate: '2026-12-20',
    preferredTime: '10:00',
    emailConsent: true,
    services: [
      { serviceId: idA, quantity: 6 },
      { serviceId: idB, quantity: 1 },
    ],
  });
  assert.notStrictEqual(fp1, fpDifferentQty);
});

await runMockedTest('T03. Preferred date & preferred time changes yield distinct fingerprints', async () => {
  const svcId = new mongoose.Types.ObjectId().toString();
  const base = {
    customerName: 'Dr. Bob',
    email: 'bob@lab.org',
    phone: '9876543210',
    sampleType: 'DNA Extract',
    preferredDate: '2026-12-20',
    preferredTime: '10:00',
    emailConsent: true,
    services: [{ serviceId: svcId, quantity: 1 }],
  };
  const diffDate = { ...base, preferredDate: '2026-12-21' };
  const diffTime = { ...base, preferredTime: '14:00' };

  assert.notStrictEqual(computeCanonicalBookingFingerprint(base), computeCanonicalBookingFingerprint(diffDate));
  assert.notStrictEqual(computeCanonicalBookingFingerprint(base), computeCanonicalBookingFingerprint(diffTime));
  assert.strictEqual(buildCanonicalBookingPayload({ ...base, website: 'spam-bot' }).website, undefined);
});

await runMockedTest('T04. Versioned HMAC receipt derivation (v1.) & 7-day secret rotation compatibility', async () => {
  const bookingId = 'BV-20261201-ABC123';
  const key = crypto.randomUUID();
  const registry = {
    v1: 'secret_v1_very_strong_random_key_32bytes',
    v2: 'secret_v2_rotated_strong_random_key_32b',
  };

  const d1 = deriveVersionedReceiptToken({ bookingId, idempotencyKey: key, version: 'v1', secretRegistry: registry });
  const d1Again = deriveVersionedReceiptToken({ bookingId, idempotencyKey: key, version: 'v1', secretRegistry: registry });
  assert.ok(d1.token.startsWith('v1.'));
  assert.strictEqual(d1.token, d1Again.token);
  assert.strictEqual(d1.hash, d1Again.hash);
  assert.strictEqual(verifyTokenHash(d1.token, d1.hash), true);

  // Rotate to v2; old v1 receipt still derives and verifies cleanly
  const d2 = deriveVersionedReceiptToken({ bookingId, idempotencyKey: key, version: 'v2', secretRegistry: registry });
  assert.ok(d2.token.startsWith('v2.'));
  assert.notStrictEqual(d1.token, d2.token);
  assert.strictEqual(verifyTokenHash(d1.token, d1.hash), true);
  assert.strictEqual(verifyTokenHash(d2.token, d2.hash), true);
});

await runMockedTest('T05. Receipt derivation secret is decoupled from SESSION_SECRET', async () => {
  assert.ok(env.receiptDerivationSecret);
  assert.notStrictEqual(env.receiptDerivationSecret, env.sessionSecret);
});

await runMockedTest('T06. Legacy random-token (v0) receipt verification compatibility preserved', async () => {
  const { token, hash } = generateReceiptTokenPair();
  assert.strictEqual(verifyTokenHash(token, hash), true);
  assert.strictEqual(verifyTokenHash(`${token}_tamper`, hash), false);
});

await runMockedTest('T07. Client sessionStorage stores strictly Zero-PII & blocks uninitialized POSTs', async () => {
  resetInFlightInitForTest();
  const storage = createMemoryStorage();
  let initCalls = 0;

  const initFn = async (initRequestId, recoveryToken) => {
    initCalls++;
    assert.ok(initRequestId);
    assert.ok(recoveryToken.length >= 32);
    return { idempotencyKey: '11111111-1111-4111-8111-111111111111', status: 'initialized' };
  };

  // Concurrent React StrictMode double calls collapse into 1 HTTP request
  const [s1, s2] = await Promise.all([
    ensureInitializedSession({ initFn, storage }),
    ensureInitializedSession({ initFn, storage }),
  ]);

  assert.strictEqual(initCalls, 1);
  assert.strictEqual(s1.idempotencyKey, s2.idempotencyKey);

  const rawStored = JSON.parse(storage.getItem('biovault_idempotency_session'));
  assert.deepStrictEqual(
    Object.keys(rawStored).sort(),
    ['createdAt', 'idempotencyKey', 'initRequestId', 'recoveryToken', 'state'],
  );
  assert.strictEqual(rawStored.customerName, undefined);
  assert.strictEqual(rawStored.email, undefined);
  assert.strictEqual(rawStored.phone, undefined);
});

await runMockedTest('T08. Client lost /init response retry reuses the exact same initRequestId & recoveryToken', async () => {
  resetInFlightInitForTest();
  const storage = createMemoryStorage();
  const seenInitIds = [];
  const seenTokens = [];
  let attempt = 0;

  const flakyInit = async (initId, token) => {
    attempt++;
    seenInitIds.push(initId);
    seenTokens.push(token);
    if (attempt === 1) {
      throw new Error('Network dropped before /init response received');
    }
    return { idempotencyKey: '22222222-2222-4222-8222-222222222222', status: 'initialized' };
  };

  await assert.rejects(() => ensureInitializedSession({ initFn: flakyInit, storage }));
  // Stored session must still preserve initRequestId & recoveryToken while state === 'initializing'
  const mid = readStoredSession(storage);
  assert.strictEqual(mid.state, 'initializing');
  assert.strictEqual(mid.idempotencyKey, null);

  const recovered = await ensureInitializedSession({ initFn: flakyInit, storage });
  assert.strictEqual(recovered.idempotencyKey, '22222222-2222-4222-8222-222222222222');
  assert.strictEqual(seenInitIds[0], seenInitIds[1], 'Must reuse same initRequestId on retry');
  assert.strictEqual(seenTokens[0], seenTokens[1], 'Must reuse same recoveryToken on retry');
});

await runMockedTest('T09. Client error classification distinguishes definitive JSON rejection from ambiguous HTML 403 / timeout', async () => {
  const definitive = classifySubmissionError({
    response: { status: 400, data: { error: { code: 'INVALID_INPUT', message: 'Bad phone' } } },
  });
  assert.strictEqual(definitive.category, 'definitive_rejection');

  const inFlight = classifySubmissionError({
    response: { status: 409, data: { error: { code: 'IDEMPOTENCY_IN_FLIGHT', message: 'Processing' } } },
  });
  assert.strictEqual(inFlight.category, 'in_flight');

  const proxyHtml403 = classifySubmissionError({
    response: { status: 403, data: '<html><body>Cloudflare WAF</body></html>' },
  });
  assert.strictEqual(proxyHtml403.category, 'uncertain');

  const timeoutErr = classifySubmissionError({ code: 'ECONNABORTED', message: 'timeout of 30000ms exceeded' });
  assert.strictEqual(timeoutErr.category, 'uncertain');
});

await runMockedTest('T10. Bounded polling on 404 / in_progress never rotates key and exits cleanly', async () => {
  let pollCount = 0;
  const resNotFound = await pollIdempotencyStatus(generateUuidV4(), generateRecoveryToken(), {
    delaysMs: [5, 5, 5],
    statusFn: async () => {
      pollCount++;
      const e = new Error('Not found');
      e.response = { status: 404 };
      throw e;
    },
  });
  assert.strictEqual(resNotFound.outcome, 'not_found');
  assert.strictEqual(pollCount, 1);

  let inProgressPolls = 0;
  const resCompleted = await pollIdempotencyStatus(generateUuidV4(), generateRecoveryToken(), {
    delaysMs: [5, 5, 5],
    statusFn: async () => {
      inProgressPolls++;
      if (inProgressPolls < 2) return { status: 'in_progress' };
      return { status: 'completed', bookingId: 'BV-20261201-XYZ999', receiptToken: 'v1.token' };
    },
  });
  assert.strictEqual(resCompleted.outcome, 'completed');
  assert.strictEqual(resCompleted.data.bookingId, 'BV-20261201-XYZ999');
});

await runMockedTest('T11. Client explicit Start Over preserves key if /abandon fails offline, clears on confirmation', async () => {
  const storage = createMemoryStorage();
  writeStoredSession(
    {
      initRequestId: generateUuidV4(),
      recoveryToken: generateRecoveryToken(),
      idempotencyKey: '33333333-3333-4333-8333-333333333333',
      state: 'submitted_uncertain',
    },
    storage,
  );

  // Offline /abandon failure MUST preserve sessionStorage
  await assert.rejects(() =>
    abandonAndClearSession({
      storage,
      abandonFn: async () => {
        throw new Error('Network offline');
      },
    }),
  );
  assert.ok(readStoredSession(storage), 'Credentials must be preserved when /abandon fails');

  // Confirmed /abandon clears sessionStorage cleanly
  const okRes = await abandonAndClearSession({
    storage,
    abandonFn: async () => ({ status: 'abandoned', message: 'Cancelled' }),
  });
  assert.strictEqual(okRes.action, 'abandoned');
  assert.strictEqual(readStoredSession(storage), null);
});

await runMockedTest('T12. URL fragment (#token=) & legacy (?token=) extraction sanitizes URL bar and recovers across F5 refresh in same tab', async () => {
  const storage = createMemoryStorage();
  let replacedPath = null;
  const mockHistory = { replaceState: (_s, _t, url) => { replacedPath = url; } };

  // 1. Direct navigation via #token= sanitizes URL bar and persists tab-scoped token for BV-1
  const tok1 = extractAndSanitizeReceiptToken({
    bookingId: 'BV-1',
    locationObj: { pathname: '/order/receipt/BV-1', hash: '#token=v1.abc_123', search: '' },
    historyObj: mockHistory,
    storageObj: storage,
  });
  assert.strictEqual(tok1, 'v1.abc_123');
  assert.strictEqual(replacedPath, '/order/receipt/BV-1');

  // 2. Simulated F5 refresh on /order/receipt/BV-1 (empty hash & search) recovers token from sessionStorage
  const afterRefresh = extractAndSanitizeReceiptToken({
    bookingId: 'BV-1',
    locationObj: { pathname: '/order/receipt/BV-1', hash: '', search: '' },
    historyObj: mockHistory,
    storageObj: storage,
  });
  assert.strictEqual(afterRefresh, 'v1.abc_123');

  // 3. Legacy email link (?token=) on BV-2 sanitizes URL, saves BV-2 token, and clears BV-1 stale token
  replacedPath = null;
  const tok2 = extractAndSanitizeReceiptToken({
    bookingId: 'BV-2',
    locationObj: { pathname: '/order/receipt/BV-2', hash: '', search: '?token=legacyTokenXYZ' },
    historyObj: mockHistory,
    storageObj: storage,
  });
  assert.strictEqual(tok2, 'legacyTokenXYZ');
  assert.strictEqual(replacedPath, '/order/receipt/BV-2');
  assert.strictEqual(storage.getItem('biovault_receipt_access:BV-1'), null, 'Stale token for BV-1 must be removed');

  // 4. Explicit cleanup on invalid receipt verification (401/404) & TTL expiry cleanup
  removeTabReceiptToken('BV-2', { storageObj: storage });
  assert.strictEqual(
    extractAndSanitizeReceiptToken({
      bookingId: 'BV-2',
      locationObj: { pathname: '/order/receipt/BV-2', hash: '', search: '' },
      historyObj: mockHistory,
      storageObj: storage,
    }),
    '',
  );

  // Expired tab token is purged cleanly
  const now = Date.now();
  extractAndSanitizeReceiptToken({
    bookingId: 'BV-3',
    locationObj: { pathname: '/order/receipt/BV-3', hash: '#token=v1.temp', search: '' },
    historyObj: mockHistory,
    storageObj: storage,
    ttlMs: 1000,
    nowMs: now,
  });
  assert.strictEqual(
    extractAndSanitizeReceiptToken({
      bookingId: 'BV-3',
      locationObj: { pathname: '/order/receipt/BV-3', hash: '', search: '' },
      historyObj: mockHistory,
      storageObj: storage,
      nowMs: now + 5000,
    }),
    '',
  );
});

await runMockedTest('T12b. StrictMode aborted mount cleanup does not cancel shared initialization for active mount', async () => {
  resetInFlightInitForTest();
  const storage = createMemoryStorage();
  let initCalls = 0;

  const initFn = async (initId, token) => {
    initCalls++;
    await new Promise((r) => setTimeout(r, 25));
    return { idempotencyKey: '44444444-4444-4444-8444-444444444444', status: 'initialized', initId, token };
  };

  const c1 = new AbortController();
  const c2 = new AbortController();

  const p1 = ensureInitializedSession({ initFn, storage, signal: c1.signal });
  const p2 = ensureInitializedSession({ initFn, storage, signal: c2.signal });

  // Simulate React StrictMode mount-1 cleanup abort while mount-2 stays active
  c1.abort();

  await assert.rejects(() => p1, (e) => e.code === 'ERR_CANCELED');
  const activeRes = await p2;
  assert.strictEqual(activeRes.idempotencyKey, '44444444-4444-4444-8444-444444444444');
  assert.strictEqual(initCalls, 1, 'Mount 1 abort must not trigger a second /init or cancel mount 2');
});

// --- Fault-Injection Transaction Tests (Mocked Session & Models) ---
function createMockSessionMongoose(withTxBehavior) {
  return {
    startSession: async () => ({
      withTransaction: withTxBehavior,
      endSession: async () => {},
    }),
  };
}

await runMockedTest('T13 [T60]. Booking insert failure aborts transaction & leaves IdempotencyRecord in_progress (never completed)', async () => {
  const key = generateUuidV4();
  const token = generateRecoveryToken();
  const tokenHash = hashToken(token);
  const store = {
    record: {
      key,
      recoveryTokenHash: tokenHash,
      status: 'in_progress',
      leaseOwner: 'worker_1',
      leaseVersion: 1,
      leaseExpiresAt: new Date(Date.now() + 60000),
      expiresAt: new Date(Date.now() + 86400000),
    },
    booking: null,
  };

  let statusHistoryInsideTx = [];
  const mockModels = {
    mongoose: createMockSessionMongoose(async (cb) => {
      await cb();
    }),
    IdempotencyRecord: {
      findOneAndUpdate: () => ({
        lean: async () => {
          statusHistoryInsideTx.push(store.record.status);
          return { ...store.record };
        },
      }),
      findOne: () => ({
        select: () => ({
          lean: async () => ({ ...store.record }),
        }),
      }),
      updateOne: async () => {
        store.record.status = 'completed';
        return { matchedCount: 1, modifiedCount: 1 };
      },
    },
    AbandonedIdempotencyKey: {
      exists: () => ({ session: async () => false }),
      findOne: () => ({ lean: async () => null }),
    },
    Booking: {
      create: async () => {
        throw new Error('Simulated Booking write failure');
      },
      findOne: () => ({ lean: async () => store.booking }),
    },
  };

  await assert.rejects(
    () =>
      commitBookingWithTransaction({
        idempotencyKey: key,
        recoveryTokenHash: tokenHash,
        activeLease: store.record,
        formatSafeReceiptPayload: (d) => d,
        buildBookingDocument: async () => ({
          docData: { bookingId: 'BV-FAIL-1' },
          derivedToken: { token: 'v1.abc', hash: 'h', version: 'v1' },
        }),
        models: mockModels,
      }),
    (err) => err.code === 'TRANSACTION_OUTCOME_UNCERTAIN',
  );

  assert.strictEqual(statusHistoryInsideTx[0], 'in_progress', 'Must remain in_progress before Booking.create');
  assert.strictEqual(store.record.status, 'in_progress', 'Record must never become completed if Booking insert fails');
});

await runMockedTest('T14 [T61]. Final update matching zero rows aborts commit cleanly', async () => {
  const key = generateUuidV4();
  const tokenHash = hashToken(generateRecoveryToken());
  const lease = { key, leaseOwner: 'w1', leaseVersion: 1, status: 'in_progress' };

  const mockModels = {
    mongoose: createMockSessionMongoose(async (cb) => cb()),
    IdempotencyRecord: {
      findOneAndUpdate: () => ({ lean: async () => lease }),
      updateOne: async () => ({ matchedCount: 0, modifiedCount: 0 }),
    },
    AbandonedIdempotencyKey: {
      exists: () => ({ session: async () => false }),
    },
    Booking: {
      create: async ([doc]) => [doc],
    },
  };

  await assert.rejects(
    () =>
      commitBookingWithTransaction({
        idempotencyKey: key,
        recoveryTokenHash: tokenHash,
        activeLease: lease,
        formatSafeReceiptPayload: (d) => d,
        buildBookingDocument: async () => ({
          docData: { bookingId: 'BV-ZERO-UPDATE' },
          derivedToken: { token: 'v1.x', hash: 'h', version: 'v1' },
        }),
        models: mockModels,
      }),
    (err) => err.code === 'IDEMPOTENCY_FINAL_UPDATE_MISMATCH',
  );
});

await runMockedTest('T15 [T63]. Simulated TransientTransactionError retries callback & creates strictly 1 Booking', async () => {
  const key = generateUuidV4();
  const token = generateRecoveryToken();
  const tokenHash = hashToken(token);
  let bookingInsertCount = 0;
  let txAttempts = 0;

  const store = {
    record: {
      key,
      recoveryTokenHash: tokenHash,
      status: 'in_progress',
      leaseOwner: 'w1',
      leaseVersion: 1,
      leaseExpiresAt: new Date(Date.now() + 60000),
    },
  };

  const mockModels = {
    mongoose: createMockSessionMongoose(async (cb) => {
      // Attempt 1 throws TransientTransactionError before commit; Attempt 2 succeeds
      txAttempts++;
      try {
        await cb();
      } catch (e) {
        if (e.hasErrorLabel?.('TransientTransactionError')) {
          txAttempts++;
          // Rollback simulated state before retry
          bookingInsertCount = 0;
          store.record.status = 'in_progress';
          await cb();
          return;
        }
        throw e;
      }
    }),
    IdempotencyRecord: {
      findOneAndUpdate: () => ({ lean: async () => ({ ...store.record }) }),
      updateOne: async (_filter, update) => {
        Object.assign(store.record, update.$set);
        return { matchedCount: 1, modifiedCount: 1 };
      },
    },
    AbandonedIdempotencyKey: { exists: () => ({ session: async () => false }) },
    Booking: {
      create: async ([doc]) => {
        bookingInsertCount++;
        if (txAttempts === 1) {
          const transient = new Error('WriteConflict');
          transient.hasErrorLabel = (l) => l === 'TransientTransactionError';
          throw transient;
        }
        return [doc];
      },
    },
  };

  const result = await commitBookingWithTransaction({
    idempotencyKey: key,
    recoveryTokenHash: tokenHash,
    activeLease: store.record,
    formatSafeReceiptPayload: (d) => d,
    buildBookingDocument: async ({ idempotencyKey: k }) => ({
      docData: { bookingId: 'BV-RETRY-1', idempotencyKey: k, receiptTokenVersion: 'v1' },
      derivedToken: deriveVersionedReceiptToken({ bookingId: 'BV-RETRY-1', idempotencyKey: k }),
    }),
    models: mockModels,
  });

  assert.strictEqual(txAttempts, 2);
  assert.strictEqual(bookingInsertCount, 1);
  assert.strictEqual(result.idempotentReplay, false);
  assert.strictEqual(store.record.status, 'completed');
});

await runMockedTest('T16. UnknownTransactionCommitResult exhaustion reconciles completed Booking cleanly without duplicate insert', async () => {
  const key = generateUuidV4();
  const tokenHash = hashToken(generateRecoveryToken());
  const committedDoc = {
    bookingId: 'BV-UNKNOWN-ACK',
    idempotencyKey: key,
    receiptTokenVersion: 'v1',
  };

  const mockModels = {
    mongoose: createMockSessionMongoose(async () => {
      const err = new Error('UnknownTransactionCommitResult');
      err.errorLabels = ['UnknownTransactionCommitResult'];
      throw err;
    }),
    IdempotencyRecord: {
      findOne: () => ({
        select: () => ({
          lean: async () => ({
            key,
            recoveryTokenHash: tokenHash,
            status: 'completed',
            bookingId: committedDoc.bookingId,
            tokenVersion: 'v1',
          }),
        }),
      }),
    },
    AbandonedIdempotencyKey: { findOne: () => ({ lean: async () => null }) },
    Booking: { findOne: () => ({ lean: async () => committedDoc }) },
  };

  const res = await commitBookingWithTransaction({
    idempotencyKey: key,
    recoveryTokenHash: tokenHash,
    activeLease: { key, leaseOwner: 'w1', leaseVersion: 1 },
    formatSafeReceiptPayload: (d) => d,
    buildBookingDocument: async () => ({}),
    models: mockModels,
  });

  assert.strictEqual(res.idempotentReplay, true);
  assert.strictEqual(res.booking.bookingId, 'BV-UNKNOWN-ACK');
  assert.ok(res.receiptToken.startsWith('v1.'));
});

await runMockedTest('T17 [T64]. Completed IdempotencyRecord with missing Booking fails closed (INTEGRITY_FAILURE_MISSING_BOOKING)', async () => {
  const key = generateUuidV4();
  const token = generateRecoveryToken();
  const tokenHash = hashToken(token);

  const mockModels = {
    mongoose: createMockSessionMongoose(async () => {}),
    IdempotencyRecord: {
      findOne: () => ({
        select: () => ({
          lean: async () => ({
            key,
            recoveryTokenHash: tokenHash,
            status: 'completed',
            bookingId: 'BV-GHOST-1',
            expiresAt: new Date(Date.now() + 86400000),
          }),
        }),
      }),
    },
    AbandonedIdempotencyKey: { findOne: () => ({ select: () => ({ lean: async () => null }) }) },
    Booking: { findOne: () => ({ lean: async () => null }) }, // Missing Booking!
  };

  await assert.rejects(
    () => getIdempotencyStatus({ key, recoveryToken: token, models: mockModels }),
    (err) => err.code === 'INTEGRITY_FAILURE_MISSING_BOOKING' && err.status === 500,
  );
});

await runMockedTest('T18. UnknownTransactionCommitResult during Abandonment reconciles cleanly (abandoned vs already_completed vs 503)', async () => {
  const key = generateUuidV4();
  const token = generateRecoveryToken();
  const tokenHash = hashToken(token);

  // Case A: Reconciliation sees completed Booking
  const modelsCompleted = {
    mongoose: createMockSessionMongoose(async () => {
      throw new Error('UnknownTransactionCommitResult');
    }),
    IdempotencyRecord: {
      findOne: () => ({
        select: () => ({
          lean: async () => ({
            key,
            recoveryTokenHash: tokenHash,
            status: 'completed',
            bookingId: 'BV-WON-ABANDON',
            expiresAt: new Date(Date.now() + 86400000),
          }),
        }),
      }),
    },
    AbandonedIdempotencyKey: { findOne: () => ({ select: () => ({ lean: async () => null }) }) },
    Booking: {
      findOne: () => ({ lean: async () => ({ bookingId: 'BV-WON-ABANDON', idempotencyKey: key }) }),
      exists: async () => true,
    },
  };

  const outCompleted = await abandonIdempotencySession({ key, recoveryToken: token, models: modelsCompleted });
  assert.strictEqual(outCompleted.status, 'already_completed');
  assert.strictEqual(outCompleted.bookingId, 'BV-WON-ABANDON');

  // Case B: Reconciliation sees still in_progress -> throws 503 TRANSACTION_OUTCOME_UNCERTAIN
  const modelsUncertain = {
    mongoose: createMockSessionMongoose(async () => {
      throw new Error('UnknownTransactionCommitResult');
    }),
    IdempotencyRecord: {
      findOne: () => ({
        select: () => ({
          lean: async () => ({
            key,
            recoveryTokenHash: tokenHash,
            status: 'in_progress',
            expiresAt: new Date(Date.now() + 86400000),
          }),
        }),
      }),
    },
    AbandonedIdempotencyKey: { findOne: () => ({ select: () => ({ lean: async () => null }) }) },
    Booking: { exists: async () => false },
  };

  await assert.rejects(
    () => abandonIdempotencySession({ key, recoveryToken: token, models: modelsUncertain }),
    (err) => err.status === 503 && err.code === 'TRANSACTION_OUTCOME_UNCERTAIN',
  );
});

// =============================================================================
// PART B: REAL MONGODB REPLICA-SET INTEGRATION TESTS (ISOLATED TEST DATABASE)
// =============================================================================
console.log('\n=== PART B: Real MongoDB Replica-Set Integration Tests (Isolated DB) ===');

const ISOLATED_TEST_DB = 'biovault_ib2_isolated_test';

if (!env.mongodbUri) {
  throw new Error('MONGODB_URI is required to run isolated MongoDB replica-set tests.');
}

await mongoose.connect(env.mongodbUri, {
  maxPoolSize: 10,
  minPoolSize: 0,
  serverSelectionTimeoutMS: 10000,
  family: 4,
});

const hello = await mongoose.connection.db.admin().command({ hello: 1 });
assert.ok(hello.setName, `Expected replica set topology for transactions, got: ${JSON.stringify(hello)}`);
console.log(`[info] Verified Replica Set topology: ${hello.setName} (maxWireVersion: ${hello.maxWireVersion})`);

const isoConn = mongoose.connection.useDb(ISOLATED_TEST_DB, { useCache: false });
// Clean slate before running isolated suite
await isoConn.dropDatabase();

const IsoBooking = isoConn.model('Booking', Booking.schema);
const IsoIdempotency = isoConn.model('IdempotencyRecord', IdempotencyRecord.schema);
const IsoAbandoned = isoConn.model('AbandonedIdempotencyKey', AbandonedIdempotencyKey.schema);
const IsoEmailOutbox = isoConn.model('EmailOutbox', EmailOutbox.schema);
const IsoService = isoConn.model('Service', Service.schema);
const IsoGuard = isoConn.model('Guard', Guard.schema);
await IsoEmailOutbox.createIndexes();

const isoModels = {
  mongoose: { startSession: () => isoConn.startSession() },
  Booking: IsoBooking,
  IdempotencyRecord: IsoIdempotency,
  AbandonedIdempotencyKey: IsoAbandoned,
  EmailOutbox: IsoEmailOutbox,
  Service: IsoService,
  Guard: IsoGuard,
};

let emailDispatchCount = 0;
const isoEmailConfigValidator = () => ({
  configured: true,
  provider: 'apps_script',
  hasNotificationRecipient: true,
});
const isoOutboxWorker = createOutboxWorker({
  workerId: 'ib2-isolated-test-worker',
  EmailOutbox: IsoEmailOutbox,
  Booking: IsoBooking,
  isDatabaseConnected: () => true,
  validateEmailConfig: isoEmailConfigValidator,
  adminNotificationEmail: 'bio26vault@gmail.com',
  emailFrom: 'bio26vault@gmail.com',
  emailReplyTo: 'biovault26@gmail.com',
  sender: async () => {
    emailDispatchCount++;
    return {
      success: true,
      id: `ib2-mock-msg-${emailDispatchCount}`,
    };
  },
});

// Mount isolated Express app for end-to-end HTTP + Rate-Limit verification
const isoApp = express();
isoApp.use(express.json());
const isoRouter = express.Router();

const testInitLimiter = rateLimit({ windowMs: 60_000, max: 50, standardHeaders: true, legacyHeaders: false });
const testStatusLimiter = rateLimit({
  windowMs: 60_000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: { code: 'RATE_LIMIT_EXCEEDED', message: 'Status rate limit exceeded' } },
});

isoRouter.post('/bookings/idempotency/init', testInitLimiter, createInitIdempotencyHandler({ models: isoModels }));
isoRouter.get('/bookings/idempotency/:key', testStatusLimiter, createGetIdempotencyStatusHandler({ models: isoModels }));
isoRouter.post('/bookings/idempotency/:key/abandon', createAbandonIdempotencyHandler({ models: isoModels }));
isoRouter.post(
  '/bookings',
  createBookingHandler({
    models: isoModels,
    emailConfigValidator: isoEmailConfigValidator,
    outboxNudger: () => {},
  }),
);
isoRouter.get('/bookings/:bookingId/receipt', async (req, res) => {
  // Verify receipt token against IsoBooking
  const bookingId = String(req.params.bookingId || '').toUpperCase();
  const rawToken = String(req.get('x-receipt-token') || req.query.token || '').trim();
  if (!bookingId || !rawToken) return res.status(401).json({ error: { message: 'Token required' } });
  const b = await IsoBooking.findOne({ bookingId }).select('+receiptTokenHash').lean();
  if (!b || !verifyTokenHash(rawToken, b.receiptTokenHash)) {
    return res.status(404).json({ error: { message: 'Invalid receipt token' } });
  }
  return res.status(200).json({ booking: { bookingId: b.bookingId, customerName: b.customerName } });
});
isoApp.use('/api', isoRouter);

const isoServer = http.createServer(isoApp);
await new Promise((resolve) => isoServer.listen(0, '127.0.0.1', resolve));
const isoBaseUrl = `http://127.0.0.1:${isoServer.address().port}/api`;

// Seed 2 services ONLY in isolated test DB
const [svcSeq, svcPcr] = await IsoService.create([
  {
    name: 'Whole Genome Sequencing',
    slug: 'whole-genome-sequencing',
    category: 'Molecular & Genetic Analysis',
    price: 15000,
    priceStatus: 'confirmed',
    isActive: true,
  },
  {
    name: 'Quantitative PCR Assay',
    slug: 'quantitative-pcr-assay',
    category: 'Microbial Identification Services',
    price: 4500,
    priceStatus: 'confirmed',
    isActive: true,
  },
]);

function makeValidPayload(overrides = {}) {
  return {
    customerName: 'Dr. Priya Nair',
    email: 'priya.nair@biolab.org',
    phone: '9876543210',
    organisation: 'Institute of Genomics',
    location: 'Bengaluru',
    services: [{ serviceId: svcSeq._id.toString(), serviceSlug: svcSeq.slug, quantity: 2 }],
    sampleType: 'Genomic DNA',
    sampleDescription: 'Extracted purified gDNA',
    additionalRequirements: 'Express turnaround',
    preferredDate: makeFutureDateStr(15),
    emailConsent: true,
    whatsappConsent: false,
    ...overrides,
  };
}

try {
  await runRealTest('T19. Safe production index migration checks duplicates, creates all 5 indexes, and reruns cleanly', async () => {
    const dryRes = await runIb2IndexMigration(isoConn.db, { dryRun: true });
    assert.strictEqual(dryRes.ok, true);
    assert.strictEqual(dryRes.conflicts.length, 0);

    const applyRes = await runIb2IndexMigration(isoConn.db, { dryRun: false });
    assert.strictEqual(applyRes.ok, true);
    assert.strictEqual(applyRes.verified.length, 5);
    assert.ok(applyRes.verified.every((v) => v.present === true));

    // Rerun safety: second apply creates 0 duplicates and succeeds
    const rerunRes = await runIb2IndexMigration(isoConn.db, { dryRun: false });
    assert.strictEqual(rerunRes.ok, true);
    assert.strictEqual(rerunRes.created.length, 0);
  });

  await runRealTest('T20. Init retry & concurrent E11000 race recover exact same idempotencyKey; wrong token gets 403', async () => {
    const initId = generateUuidV4();
    const token = generateRecoveryToken();
    const wrongToken = generateRecoveryToken();

    // Concurrent initialization race with identical initRequestId + recoveryToken
    const [r1, r2] = await Promise.all([
      fetch(`${isoBaseUrl}/bookings/idempotency/init`, {
        method: 'POST',
        headers: { 'X-Init-Request-Id': initId, 'X-Recovery-Token': token },
      }),
      fetch(`${isoBaseUrl}/bookings/idempotency/init`, {
        method: 'POST',
        headers: { 'X-Init-Request-Id': initId, 'X-Recovery-Token': token },
      }),
    ]);

    const d1 = await r1.json();
    const d2 = await r2.json();
    assert.ok([200, 201].includes(r1.status) && [200, 201].includes(r2.status));
    assert.strictEqual(d1.idempotencyKey, d2.idempotencyKey, 'Concurrent init must return identical key');
    assert.strictEqual(await IsoIdempotency.countDocuments({ initRequestId: initId }), 1);

    // Mismatched recoveryToken attempting to reuse initRequestId -> 403
    const badRes = await fetch(`${isoBaseUrl}/bookings/idempotency/init`, {
      method: 'POST',
      headers: { 'X-Init-Request-Id': initId, 'X-Recovery-Token': wrongToken },
    });
    assert.strictEqual(badRes.status, 403);
    const badData = await badRes.json();
    assert.strictEqual(badData.idempotencyKey, undefined);
  });

  await runRealTest('T21. Unregistered keys are rejected on POST /bookings (409) and POST /abandon (404) without tombstones', async () => {
    const fakeKey = generateUuidV4();
    const fakeTok = generateRecoveryToken();

    const postRes = await fetch(`${isoBaseUrl}/bookings`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': fakeKey,
        'X-Recovery-Token': fakeTok,
      },
      body: JSON.stringify(makeValidPayload()),
    });
    assert.strictEqual(postRes.status, 409);

    const abandonRes = await fetch(`${isoBaseUrl}/bookings/idempotency/${fakeKey}/abandon`, {
      method: 'POST',
      headers: { 'X-Recovery-Token': fakeTok },
    });
    assert.strictEqual(abandonRes.status, 404);
    assert.strictEqual(await IsoAbandoned.exists({ key: fakeKey }), null, 'Must never create tombstone for unknown key');
  });

  await runRealTest('T22. Complete booking lifecycle, replay without duplicate emails, 422 payload mismatch, and header receipt view', async () => {
    const initId = generateUuidV4();
    const recTok = generateRecoveryToken();
    const beforeEmails = emailDispatchCount;

    const initRes = await fetch(`${isoBaseUrl}/bookings/idempotency/init`, {
      method: 'POST',
      headers: { 'X-Init-Request-Id': initId, 'X-Recovery-Token': recTok },
    });
    const { idempotencyKey } = await initRes.json();

    const payload = makeValidPayload({
      // Duplicate service IDs test normalization consistency
      services: [
        { serviceId: svcSeq._id.toString(), quantity: 1 },
        { serviceId: svcSeq._id.toString(), quantity: 2 },
      ],
    });

    const createRes = await fetch(`${isoBaseUrl}/bookings`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': idempotencyKey,
        'X-Recovery-Token': recTok,
      },
      body: JSON.stringify(payload),
    });
    assert.strictEqual(createRes.status, 201);
    const created = await createRes.json();
    assert.ok(created.booking.bookingId.startsWith('BV-'));
    assert.ok(created.receiptToken.startsWith('v1.'));
    assert.strictEqual(created.booking.services.length, 1, 'Duplicate services aggregated into single line');
    assert.strictEqual(created.booking.services[0].quantity, 3);
    await isoOutboxWorker.drainDueJobs();
    assert.strictEqual(emailDispatchCount, beforeEmails + 2);

    // Sequential replay returns 200 with exact same bookingId & receiptToken, ZERO extra emails
    const replayRes = await fetch(`${isoBaseUrl}/bookings`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': idempotencyKey,
        'X-Recovery-Token': recTok,
      },
      body: JSON.stringify(payload),
    });
    assert.strictEqual(replayRes.status, 200);
    assert.strictEqual(replayRes.headers.get('x-idempotent-replay'), 'true');
    const replayed = await replayRes.json();
    assert.strictEqual(replayed.booking.bookingId, created.booking.bookingId);
    assert.strictEqual(replayed.receiptToken, created.receiptToken);
    await isoOutboxWorker.drainDueJobs();
    assert.strictEqual(emailDispatchCount, beforeEmails + 2, 'Replay must NOT dispatch notifications again');

    // Verify receipt via x-receipt-token header (AND legacy ?token= query param)
    const rcHeaderRes = await fetch(`${isoBaseUrl}/bookings/${created.booking.bookingId}/receipt`, {
      headers: { 'x-receipt-token': replayed.receiptToken },
    });
    assert.strictEqual(rcHeaderRes.status, 200);
    const rcQueryRes = await fetch(
      `${isoBaseUrl}/bookings/${created.booking.bookingId}/receipt?token=${encodeURIComponent(replayed.receiptToken)}`,
    );
    assert.strictEqual(rcQueryRes.status, 200);

    // Same key with changed payload -> HTTP 422 IDEMPOTENCY_PAYLOAD_MISMATCH
    const mismatchRes = await fetch(`${isoBaseUrl}/bookings`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': idempotencyKey,
        'X-Recovery-Token': recTok,
      },
      body: JSON.stringify(makeValidPayload({ customerName: 'Modified Name' })),
    });
    assert.strictEqual(mismatchRes.status, 422);
    const mismatchData = await mismatchRes.json();
    assert.strictEqual(mismatchData.error.code, 'IDEMPOTENCY_PAYLOAD_MISMATCH');
  });

  await runRealTest('T23. Concurrent same-key POST requests create strictly 1 Booking (1 commits, 1 replays or gets 409 in-flight)', async () => {
    const initId = generateUuidV4();
    const recTok = generateRecoveryToken();
    const beforeEmails = emailDispatchCount;

    const initRes = await fetch(`${isoBaseUrl}/bookings/idempotency/init`, {
      method: 'POST',
      headers: { 'X-Init-Request-Id': initId, 'X-Recovery-Token': recTok },
    });
    const { idempotencyKey } = await initRes.json();
    const payload = makeValidPayload();

    const [c1, c2] = await Promise.all([
      fetch(`${isoBaseUrl}/bookings`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKey,
          'X-Recovery-Token': recTok,
        },
        body: JSON.stringify(payload),
      }),
      fetch(`${isoBaseUrl}/bookings`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKey,
          'X-Recovery-Token': recTok,
        },
        body: JSON.stringify(payload),
      }),
    ]);

    const statuses = [c1.status, c2.status].sort();
    assert.ok(
      (statuses[0] === 200 && statuses[1] === 201) ||
        (statuses[0] === 201 && statuses[1] === 409),
      `Expected [200,201] or [201,409], got ${JSON.stringify(statuses)}`,
    );
    await isoOutboxWorker.drainDueJobs();
    assert.strictEqual(await IsoBooking.countDocuments({ idempotencyKey }), 1);
    assert.strictEqual(emailDispatchCount, beforeEmails + 2);
  });

  await runRealTest('T24. Business rules: same customer distinct keys + different customers identical date/time + legacy Guard non-blocking', async () => {
    const sharedDate = makeFutureDateStr(25);
    const sharedEmail = 'repeat.researcher@biolab.org';

    // Populate legacy Guard with active 30s entry for this email + service to prove Guard never blocks distinct keys
    await IsoGuard.create({
      email: sharedEmail,
      duplicateKey: `${svcSeq._id.toString()}:2`,
      expiresAt: new Date(Date.now() + 30_000),
    });

    // Cleanly run 3 separate initialized enquiries with their own recovery tokens:
    const tri = await Promise.all(
      [sharedEmail, sharedEmail, 'other.scientist@uni.edu'].map(async (targetEmail) => {
        const tok = generateRecoveryToken();
        const ir = await fetch(`${isoBaseUrl}/bookings/idempotency/init`, {
          method: 'POST',
          headers: { 'X-Init-Request-Id': generateUuidV4(), 'X-Recovery-Token': tok },
        });
        const { idempotencyKey } = await ir.json();
        const br = await fetch(`${isoBaseUrl}/bookings`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Idempotency-Key': idempotencyKey,
            'X-Recovery-Token': tok,
          },
          body: JSON.stringify(makeValidPayload({ email: targetEmail, preferredDate: sharedDate })),
        });
        assert.strictEqual(br.status, 201);
        const body = await br.json();
        return body.booking.bookingId;
      }),
    );

    assert.strictEqual(new Set(tri).size, 3, 'All 3 enquiries must succeed with distinct booking references');
  });

  await runRealTest('T25. Real MongoDB transaction WriteConflict serialization: Booking Commit vs Abandonment yields strictly 1 terminal winner', async () => {
    for (let trial = 0; trial < 4; trial++) {
      const initId = generateUuidV4();
      const recTok = generateRecoveryToken();
      const initRes = await initIdempotencySession({
        initRequestId: initId,
        recoveryToken: recTok,
        models: isoModels,
      });

      const key = initRes.idempotencyKey;
      const payload = makeValidPayload();
      const fp = computeCanonicalBookingFingerprint(payload);
      const lease = await acquireBookingLease({
        key,
        recoveryToken: recTok,
        requestFingerprint: fp,
        workerId: `race_worker_${trial}`,
        models: isoModels,
      });

      // Race real MongoDB transaction commit against real MongoDB transaction abandonment
      const [bookingOutcome, abandonOutcome] = await Promise.allSettled([
        commitBookingWithTransaction({
          idempotencyKey: key,
          recoveryTokenHash: lease.recoveryTokenHash,
          activeLease: lease.activeLease,
          formatSafeReceiptPayload: (d) => d,
          models: isoModels,
          buildBookingDocument: async ({ idempotencyKey: k }) => {
            const bid = `BV-RACE-${trial}-${crypto.randomBytes(2).toString('hex')}`;
            const derived = deriveVersionedReceiptToken({ bookingId: bid, idempotencyKey: k });
            return {
              derivedToken: derived,
              docData: {
                bookingId: bid,
                idempotencyKey: k,
                customerName: payload.customerName,
                email: payload.email,
                phone: payload.phone,
                sampleType: payload.sampleType,
                receiptTokenHash: derived.hash,
                receiptTokenExpiresAt: new Date(Date.now() + 86400000),
                receiptTokenVersion: derived.version,
              },
            };
          },
        }),
        abandonIdempotencySession({
          key,
          recoveryToken: recTok,
          models: isoModels,
        }),
      ]);

      const bookingCommitted = bookingOutcome.status === 'fulfilled';
      const abandonedWon =
        abandonOutcome.status === 'fulfilled' && abandonOutcome.value.status === 'abandoned';
      const abandonSawCompleted =
        abandonOutcome.status === 'fulfilled' &&
        abandonOutcome.value.status === 'already_completed';

      const dbBookings = await IsoBooking.countDocuments({ idempotencyKey: key });
      const dbMarkers = await IsoAbandoned.countDocuments({ key });
      const finalRec = await IsoIdempotency.findOne({ key }).lean();

      // Strictly mutually exclusive invariant!
      assert.strictEqual(
        dbBookings + dbMarkers,
        1,
        `Invariant violated in trial ${trial}: bookings=${dbBookings}, markers=${dbMarkers}`,
      );

      if (finalRec.status === 'completed') {
        assert.strictEqual(dbBookings, 1);
        assert.strictEqual(bookingCommitted, true);
        assert.ok(abandonSawCompleted, 'Completed booking must NEVER transition to abandoned');
      } else {
        assert.strictEqual(finalRec.status, 'abandoned');
        assert.strictEqual(dbBookings, 0);
        assert.strictEqual(dbMarkers, 1);
        assert.strictEqual(abandonedWon, true);
      }
    }
  });

  await runRealTest('T26. Wrong/missing recovery token cannot abandon, cannot inspect status, and leaks zero bookingId', async () => {
    const recTok = generateRecoveryToken();
    const wrongTok = generateRecoveryToken();
    const { idempotencyKey } = await initIdempotencySession({
      initRequestId: generateUuidV4(),
      recoveryToken: recTok,
      models: isoModels,
    });

    // Wrong token on abandon -> 403
    const badAbandon = await fetch(`${isoBaseUrl}/bookings/idempotency/${idempotencyKey}/abandon`, {
      method: 'POST',
      headers: { 'X-Recovery-Token': wrongTok },
    });
    assert.strictEqual(badAbandon.status, 403);
    const badAbandonJson = await badAbandon.json();
    assert.strictEqual(badAbandonJson.bookingId, undefined);

    // Missing token on abandon -> 401
    const noTokAbandon = await fetch(`${isoBaseUrl}/bookings/idempotency/${idempotencyKey}/abandon`, {
      method: 'POST',
    });
    assert.strictEqual(noTokAbandon.status, 401);

    // Wrong token on status -> 403
    const badStatus = await fetch(`${isoBaseUrl}/bookings/idempotency/${idempotencyKey}`, {
      headers: { 'X-Recovery-Token': wrongTok },
    });
    assert.strictEqual(badStatus.status, 403);

    // Valid booking under legitimate token STILL succeeds after attacker failed!
    const okPost = await fetch(`${isoBaseUrl}/bookings`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': idempotencyKey,
        'X-Recovery-Token': recTok,
      },
      body: JSON.stringify(makeValidPayload()),
    });
    assert.strictEqual(okPost.status, 201);
  });

  await runRealTest('T27. Day-8 expiry (both TTL-delayed & post-TTL deleted) returns zero-disclosure 409 without duplicate booking', async () => {
    // 1. Pre-TTL deletion (record exists, expiresAt in past)
    const tokExpired = generateRecoveryToken();
    const expiredInit = await initIdempotencySession({
      initRequestId: generateUuidV4(),
      recoveryToken: tokExpired,
      models: isoModels,
    });
    await IsoIdempotency.updateOne(
      { key: expiredInit.idempotencyKey },
      { $set: { expiresAt: new Date(Date.now() - 60_000) } },
    );

    const preTtlRes = await fetch(`${isoBaseUrl}/bookings/idempotency/${expiredInit.idempotencyKey}`, {
      headers: { 'X-Recovery-Token': tokExpired },
    });
    assert.strictEqual(preTtlRes.status, 409);
    const preTtlBody = await preTtlRes.json();
    assert.strictEqual(preTtlBody.error.code, 'IDEMPOTENCY_KEY_EXPIRED');
    assert.strictEqual(preTtlBody.bookingId, undefined);

    // 2. Post-TTL deletion (IdempotencyRecord deleted by MongoDB TTL, Booking exists permanently)
    const postTtlKey = generateUuidV4();
    await IsoBooking.create({
      bookingId: 'BV-POSTTTL-888',
      idempotencyKey: postTtlKey,
      customerName: 'Secret Researcher',
      email: 'secret@lab.org',
      phone: '9876543210',
      sampleType: 'Cell Pellet',
      receiptTokenHash: hashToken('v1.some_hash'),
      receiptTokenExpiresAt: new Date(Date.now() + 86400000),
      receiptTokenVersion: 'v1',
    });

    const postTtlStatus = await fetch(`${isoBaseUrl}/bookings/idempotency/${postTtlKey}`, {
      headers: { 'X-Recovery-Token': generateRecoveryToken() },
    });
    assert.strictEqual(postTtlStatus.status, 409);
    const postTtlText = await postTtlStatus.text();
    assert.ok(!postTtlText.includes('BV-POSTTTL-888'), 'Post-TTL 409 must NEVER disclose bookingId');
    assert.ok(!postTtlText.includes('Secret Researcher'), 'Post-TTL 409 must NEVER disclose PII');

    // Delayed POST on Day 8 with that key must NOT create a duplicate booking
    const delayedPost = await fetch(`${isoBaseUrl}/bookings`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': postTtlKey,
        'X-Recovery-Token': generateRecoveryToken(),
      },
      body: JSON.stringify(makeValidPayload()),
    });
    assert.strictEqual(delayedPost.status, 409);
    assert.strictEqual(await IsoBooking.countDocuments({ idempotencyKey: postTtlKey }), 1);
  });

  await runRealTest('T28. Abandoned key remains permanently blocked after 7-day ordinary IdempotencyRecord TTL purge', async () => {
    const recTok = generateRecoveryToken();
    const { idempotencyKey } = await initIdempotencySession({
      initRequestId: generateUuidV4(),
      recoveryToken: recTok,
      models: isoModels,
    });

    const abRes = await fetch(`${isoBaseUrl}/bookings/idempotency/${idempotencyKey}/abandon`, {
      method: 'POST',
      headers: { 'X-Recovery-Token': recTok },
    });
    assert.strictEqual(abRes.status, 200);

    // Simulate Day-8 MongoDB TTL deletion of IdempotencyRecord (while AbandonedIdempotencyKey remains)
    await IsoIdempotency.deleteOne({ key: idempotencyKey });

    const delayedPost = await fetch(`${isoBaseUrl}/bookings`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': idempotencyKey,
        'X-Recovery-Token': recTok,
      },
      body: JSON.stringify(makeValidPayload()),
    });
    assert.strictEqual(delayedPost.status, 409);
    const body = await delayedPost.json();
    assert.strictEqual(body.error.code, 'IDEMPOTENCY_KEY_ABANDONED');
    assert.strictEqual(await IsoBooking.countDocuments({ idempotencyKey }), 0);
  });

  await runRealTest('T29. Expired lease takeover succeeds once and fences out stale worker', async () => {
    const recTok = generateRecoveryToken();
    const { idempotencyKey } = await initIdempotencySession({
      initRequestId: generateUuidV4(),
      recoveryToken: recTok,
      models: isoModels,
    });
    const payload = makeValidPayload();
    const fp = computeCanonicalBookingFingerprint(payload);

    // Worker 1 acquires lease, then stalls past leaseExpiresAt
    const lease1 = await acquireBookingLease({
      key: idempotencyKey,
      recoveryToken: recTok,
      requestFingerprint: fp,
      workerId: 'stale_worker_1',
      models: isoModels,
    });
    await IsoIdempotency.updateOne(
      { key: idempotencyKey },
      { $set: { leaseExpiresAt: new Date(Date.now() - 5000) } },
    );

    // Worker 2 takes over expired lease
    const lease2 = await acquireBookingLease({
      key: idempotencyKey,
      recoveryToken: recTok,
      requestFingerprint: fp,
      workerId: 'fresh_worker_2',
      models: isoModels,
    });
    assert.strictEqual(lease2.activeLease.leaseVersion, lease1.activeLease.leaseVersion + 1);

    // Stale Worker 1 resumes and tries to commit -> fenced out by conditional transaction lock!
    await assert.rejects(
      () =>
        commitBookingWithTransaction({
          idempotencyKey,
          recoveryTokenHash: lease1.recoveryTokenHash,
          activeLease: lease1.activeLease,
          formatSafeReceiptPayload: (d) => d,
          models: isoModels,
          buildBookingDocument: async () => ({
            derivedToken: { token: 'v1.z', hash: 'hz', version: 'v1' },
            docData: {
              bookingId: 'BV-ZOMBIE-1',
              idempotencyKey,
              customerName: payload.customerName,
              email: payload.email,
              phone: payload.phone,
              sampleType: payload.sampleType,
              receiptTokenHash: 'hz',
              receiptTokenExpiresAt: new Date(Date.now() + 86400000),
            },
          }),
        }),
      (err) => err.code === 'LEASE_REVOKED_OR_EXPIRED',
    );
    assert.strictEqual(await IsoBooking.countDocuments({ idempotencyKey }), 0, 'Zombie worker must not commit booking');

    // Fresh Worker 2 commits cleanly
    const winRes = await commitBookingWithTransaction({
      idempotencyKey,
      recoveryTokenHash: lease2.recoveryTokenHash,
      activeLease: lease2.activeLease,
      formatSafeReceiptPayload: (d) => d,
      models: isoModels,
      buildBookingDocument: async ({ idempotencyKey: k }) => {
        const bid = 'BV-TAKEOVER-WIN';
        const derived = deriveVersionedReceiptToken({ bookingId: bid, idempotencyKey: k });
        return {
          derivedToken: derived,
          docData: {
            bookingId: bid,
            idempotencyKey: k,
            customerName: payload.customerName,
            email: payload.email,
            phone: payload.phone,
            sampleType: payload.sampleType,
            receiptTokenHash: derived.hash,
            receiptTokenExpiresAt: new Date(Date.now() + 86400000),
            receiptTokenVersion: derived.version,
          },
        };
      },
    });
    assert.strictEqual(winRes.booking.bookingId, 'BV-TAKEOVER-WIN');
  });

  await runRealTest('T30. Validation / consent rejection keeps session initialized for clean retry with corrected data', async () => {
    const recTok = generateRecoveryToken();
    const initRes = await fetch(`${isoBaseUrl}/bookings/idempotency/init`, {
      method: 'POST',
      headers: { 'X-Init-Request-Id': generateUuidV4(), 'X-Recovery-Token': recTok },
    });
    const { idempotencyKey } = await initRes.json();

    // Missing emailConsent rejected with 400 BEFORE locking session
    const badRes = await fetch(`${isoBaseUrl}/bookings`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': idempotencyKey,
        'X-Recovery-Token': recTok,
      },
      body: JSON.stringify(makeValidPayload({ emailConsent: false })),
    });
    assert.strictEqual(badRes.status, 400);
    const recAfterBad = await IsoIdempotency.findOne({ key: idempotencyKey }).lean();
    assert.strictEqual(recAfterBad.status, 'initialized');

    // Fixing consent and submitting with same key succeeds
    const fixedRes = await fetch(`${isoBaseUrl}/bookings`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': idempotencyKey,
        'X-Recovery-Token': recTok,
      },
      body: JSON.stringify(makeValidPayload({ emailConsent: true })),
    });
    assert.strictEqual(fixedRes.status, 201);
  });

  await runRealTest('T31. Browser refresh status recovery returns completed receipt without form payload, and completed record ignores abandon', async () => {
    const recTok = generateRecoveryToken();
    const initRes = await fetch(`${isoBaseUrl}/bookings/idempotency/init`, {
      method: 'POST',
      headers: { 'X-Init-Request-Id': generateUuidV4(), 'X-Recovery-Token': recTok },
    });
    const { idempotencyKey } = await initRes.json();

    const postRes = await fetch(`${isoBaseUrl}/bookings`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': idempotencyKey,
        'X-Recovery-Token': recTok,
      },
      body: JSON.stringify(makeValidPayload()),
    });
    const created = await postRes.json();

    // Simulate browser refresh: status check with X-Recovery-Token recovers receipt directly
    const statusRes = await fetch(`${isoBaseUrl}/bookings/idempotency/${idempotencyKey}`, {
      headers: { 'X-Recovery-Token': recTok },
    });
    assert.strictEqual(statusRes.status, 200);
    const recovered = await statusRes.json();
    assert.strictEqual(recovered.status, 'completed');
    assert.strictEqual(recovered.bookingId, created.booking.bookingId);
    assert.strictEqual(recovered.receiptToken, created.receiptToken);

    // Calling abandon on completed booking never overwrites 'completed'
    const abandonRes = await fetch(`${isoBaseUrl}/bookings/idempotency/${idempotencyKey}/abandon`, {
      method: 'POST',
      headers: { 'X-Recovery-Token': recTok },
    });
    assert.strictEqual(abandonRes.status, 200);
    const abandonBody = await abandonRes.json();
    assert.strictEqual(abandonBody.status, 'already_completed');
    assert.strictEqual(abandonBody.bookingId, created.booking.bookingId);
    const finalRec = await IsoIdempotency.findOne({ key: idempotencyKey }).lean();
    assert.strictEqual(finalRec.status, 'completed');
  });

  await runRealTest('T32. Index migration dry-run & apply detect duplicate idempotencyKey in actual bookings collection and refuse index creation', async () => {
    const CONFLICT_TEST_DB = 'biovault_ib2_conflict_test';
    const conflictConn = mongoose.connection.useDb(CONFLICT_TEST_DB, { useCache: false });
    await conflictConn.dropDatabase();

    try {
      const bookingsCol = conflictConn.db.collection('bookings');
      await bookingsCol.insertMany([
        { bookingId: 'BV-DUP-1', idempotencyKey: 'dup-conflict-key-999' },
        { bookingId: 'BV-DUP-2', idempotencyKey: 'dup-conflict-key-999' },
      ]);

      const dryCheck = await runIb2IndexMigration(conflictConn.db, { dryRun: true });
      assert.strictEqual(dryCheck.ok, false, 'Migration dry-run must report conflict');
      assert.ok(
        dryCheck.conflicts.some((c) => c.collection === 'bookings' && c.field === 'idempotencyKey' && c.count === 1),
        'Must identify duplicate idempotencyKey in bookings collection',
      );

      const applyCheck = await runIb2IndexMigration(conflictConn.db, { dryRun: false });
      assert.strictEqual(applyCheck.ok, false, 'Migration apply must refuse creating unique index on conflict');
      assert.strictEqual(applyCheck.created.length, 0);

      const indexesAfter = await bookingsCol.indexes();
      assert.ok(
        !indexesAfter.some((idx) => idx.name === 'idx_booking_idempotency_key_sparse'),
        'Unique index must not be created when duplicates exist',
      );
      assert.strictEqual(await bookingsCol.countDocuments({}), 2, 'Existing documents must remain untouched');
    } finally {
      await conflictConn.dropDatabase();
    }
  });

  await runRealTest('T33. Status endpoint enforces bounded rate limit (429) against enumeration', async () => {
    const key = generateUuidV4();
    const tok = generateRecoveryToken();
    const statuses = [];
    for (let i = 0; i < 6; i++) {
      const r = await fetch(`${isoBaseUrl}/bookings/idempotency/${key}`, {
        headers: { 'X-Recovery-Token': tok },
      });
      statuses.push(r.status);
    }
    assert.ok(statuses.includes(429), `Expected bounded 429 rate limit, got: ${JSON.stringify(statuses)}`);
  });
} finally {
  isoServer.close();
  await isoConn.dropDatabase();
  await mongoose.disconnect();
}

console.log('\n' + '='.repeat(78));
console.log(
  `MOCKED UNIT/FAULT TESTS : ${mockedPasses} passed, ${mockedFailures} failed`,
);
console.log(
  `REAL REPLICA-SET TESTS  : ${realDbPasses} passed, ${realDbFailures} failed (isolated DB '${ISOLATED_TEST_DB}' dropped)`,
);
console.log('='.repeat(78));

if (mockedFailures > 0 || realDbFailures > 0) {
  process.exit(1);
}
process.exit(0);
