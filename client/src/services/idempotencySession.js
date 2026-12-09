import {
  abandonBookingIdempotency,
  getBookingIdempotencyStatus,
  initBookingIdempotency,
} from './bookingsApi.js';

/**
 * BIOVAULT Zero-PII Browser Idempotency Session Manager
 *
 * Security & Reliability Guarantees:
 * - Persists strictly zero customer PII in sessionStorage.
 * - Stores ONLY { initRequestId, recoveryToken, idempotencyKey, state, createdAt }.
 * - Retries initialization with the EXACT same initRequestId + recoveryToken if response is lost.
 * - Blocks booking POST until initialization is confirmed server-side.
 * - Never silently rotates idempotencyKey on 404, timeout, or uncertain network errors.
 * - Requires explicit server confirmation from /abandon before discarding an uncertain key.
 */

export const IDEMPOTENCY_STORAGE_KEY = 'biovault_idempotency_session';
export const DEFAULT_POLL_DELAYS_MS = [2000, 4000, 6000];

const DEFINITIVE_REJECTION_CODES = new Set([
  'INVALID_INPUT',
  'INVALID_SUBMISSION',
  'SERVICE_NOT_FOUND',
  'IDEMPOTENCY_PAYLOAD_MISMATCH',
  'IDEMPOTENCY_CREDENTIALS_REQUIRED',
  'INVALID_IDEMPOTENCY_KEY',
  'INVALID_RECOVERY_TOKEN',
  'RECOVERY_TOKEN_REQUIRED',
]);

const TERMINAL_SESSION_CODES = new Set([
  'IDEMPOTENCY_KEY_ABANDONED',
  'IDEMPOTENCY_KEY_EXPIRED',
  'SUBMISSION_SESSION_INVALID',
]);

let inFlightInitPromise = null;
let memoryFallbackStorage = null;

function getStorage(customStorage = null) {
  if (customStorage) return customStorage;
  if (typeof window !== 'undefined' && window.sessionStorage) {
    return window.sessionStorage;
  }
  return {
    getItem: (k) => (memoryFallbackStorage?.key === k ? memoryFallbackStorage.val : null),
    setItem: (k, v) => {
      memoryFallbackStorage = { key: k, val: v };
    },
    removeItem: (k) => {
      if (memoryFallbackStorage?.key === k) memoryFallbackStorage = null;
    },
  };
}

export function generateUuidV4() {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function generateRecoveryToken() {
  const bytes = new Uint8Array(32);
  globalThis.crypto.getRandomValues(bytes);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  const base64 =
    typeof btoa === 'function'
      ? btoa(binary)
      : Buffer.from(bytes).toString('base64');
  return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function readStoredSession(customStorage = null) {
  try {
    const raw = getStorage(customStorage).getItem(IDEMPOTENCY_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || !parsed.initRequestId || !parsed.recoveryToken) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function writeStoredSession(sessionData, customStorage = null) {
  try {
    // Enforce zero-PII shape explicitly
    const safeSession = {
      initRequestId: String(sessionData.initRequestId),
      recoveryToken: String(sessionData.recoveryToken),
      idempotencyKey: sessionData.idempotencyKey ? String(sessionData.idempotencyKey) : null,
      state: String(sessionData.state || 'initializing'),
      createdAt: Number(sessionData.createdAt || Date.now()),
    };
    getStorage(customStorage).setItem(IDEMPOTENCY_STORAGE_KEY, JSON.stringify(safeSession));
    return safeSession;
  } catch {
    return sessionData;
  }
}

export function clearIdempotencySession(customStorage = null) {
  inFlightInitPromise = null;
  try {
    getStorage(customStorage).removeItem(IDEMPOTENCY_STORAGE_KEY);
  } catch {
    // Ignore storage removal errors
  }
}

export function markSessionSubmittedUncertain(customStorage = null) {
  const existing = readStoredSession(customStorage);
  if (!existing || !existing.idempotencyKey) return existing;
  return writeStoredSession(
    {
      ...existing,
      state: 'submitted_uncertain',
    },
    customStorage,
  );
}

/**
 * Ensures an initialized, server-registered idempotency session exists.
 * Uses single-flight deduplication and persists pending credentials before sending /init
 * so retries after lost responses recover the exact same session.
 */
export function ensureInitializedSession({
  initFn = initBookingIdempotency,
  storage = null,
  signal = undefined,
} = {}) {
  const existing = readStoredSession(storage);
  if (
    existing &&
    existing.idempotencyKey &&
    (existing.state === 'initialized' || existing.state === 'submitted_uncertain')
  ) {
    return Promise.resolve(existing);
  }

  if (!inFlightInitPromise) {
    const runInit = async () => {
      try {
        let pending = readStoredSession(storage);
        if (!pending) {
          pending = writeStoredSession(
            {
              initRequestId: generateUuidV4(),
              recoveryToken: generateRecoveryToken(),
              idempotencyKey: null,
              state: 'initializing',
              createdAt: Date.now(),
            },
            storage,
          );
        }

        // Never bind the shared single-flight HTTP request to an individual component's AbortSignal;
        // StrictMode simulated unmounts must not abort initialization shared with the active mount.
        const data = await initFn(pending.initRequestId, pending.recoveryToken);
        if (!data?.idempotencyKey) {
          throw new Error('Initialization response did not include idempotencyKey.');
        }

        return writeStoredSession(
          {
            ...pending,
            idempotencyKey: data.idempotencyKey,
            state:
              data.status === 'completed' || data.status === 'in_progress'
                ? 'submitted_uncertain'
                : 'initialized',
          },
          storage,
        );
      } finally {
        inFlightInitPromise = null;
      }
    };

    inFlightInitPromise = runInit();
  }

  if (!signal) {
    return inFlightInitPromise;
  }

  // Per-caller abort isolation: only rejects this caller's promise without cancelling the shared request
  if (signal.aborted) {
    const abortErr = new Error('Initialization wait aborted by caller.');
    abortErr.name = 'CanceledError';
    abortErr.code = 'ERR_CANCELED';
    return Promise.reject(abortErr);
  }

  return new Promise((resolve, reject) => {
    const onAbort = () => {
      const abortErr = new Error('Initialization wait aborted by caller.');
      abortErr.name = 'CanceledError';
      abortErr.code = 'ERR_CANCELED';
      reject(abortErr);
    };
    signal.addEventListener('abort', onAbort, { once: true });
    inFlightInitPromise.then(
      (res) => {
        signal.removeEventListener('abort', onAbort);
        resolve(res);
      },
      (err) => {
        signal.removeEventListener('abort', onAbort);
        reject(err);
      },
    );
  });
}

/**
 * Distinguishes definitive application JSON rejections from ambiguous proxy/network failures.
 * Never treats non-JSON 403/502/503/504 or network drops as definitive rejections.
 */
export function classifySubmissionError(error) {
  const status = error?.response?.status;
  const errorObj = error?.response?.data?.error;
  const code = typeof errorObj?.code === 'string' ? errorObj.code : '';
  const message = typeof errorObj?.message === 'string' ? errorObj.message : '';

  if (status === 409 && code === 'IDEMPOTENCY_IN_FLIGHT') {
    return {
      category: 'in_flight',
      code,
      message: message || 'Your booking enquiry is currently being finalized.',
    };
  }

  if (status === 422 && code === 'IDEMPOTENCY_PAYLOAD_MISMATCH') {
    return {
      category: 'payload_mismatch',
      code,
      message,
    };
  }

  if (TERMINAL_SESSION_CODES.has(code)) {
    return {
      category: 'terminal_session',
      code,
      message,
    };
  }

  if (DEFINITIVE_REJECTION_CODES.has(code) && (status === 400 || status === 404 || status === 422 || status === 401 || status === 403)) {
    return {
      category: 'definitive_rejection',
      code,
      message,
    };
  }

  return {
    category: 'uncertain',
    code: code || 'OUTCOME_UNKNOWN',
    message:
      'We could not confirm whether your booking reached the server. Your submission key has been preserved so you can safely retry or start over.',
  };
}

/**
 * Bounded status polling for IN_FLIGHT or submitted_uncertain states.
 * Never generates a new key and stops cleanly after max attempts.
 */
export async function pollIdempotencyStatus(
  key,
  recoveryToken,
  {
    statusFn = getBookingIdempotencyStatus,
    delaysMs = DEFAULT_POLL_DELAYS_MS,
    signal = undefined,
  } = {},
) {
  for (let i = 0; i < delaysMs.length; i += 1) {
    if (signal?.aborted) {
      return { outcome: 'aborted' };
    }
    await new Promise((resolve) => setTimeout(resolve, delaysMs[i]));
    if (signal?.aborted) {
      return { outcome: 'aborted' };
    }

    try {
      const result = await statusFn(key, recoveryToken, { signal });
      if (result?.status === 'completed' && result?.bookingId && result?.receiptToken) {
        return { outcome: 'completed', data: result };
      }
      if (result?.status === 'initialized') {
        return { outcome: 'initialized', data: result };
      }
      // Continue polling only if still 'in_progress'
    } catch (error) {
      const status = error?.response?.status;
      const code = error?.response?.data?.error?.code;
      if (TERMINAL_SESSION_CODES.has(code)) {
        return { outcome: 'terminal', code, error };
      }
      if (status === 404) {
        return { outcome: 'not_found' };
      }
      // Transient network error during poll: continue remaining bounded attempts
    }
  }

  return { outcome: 'still_uncertain' };
}

/**
 * Explicitly abandons a session on the server before discarding local credentials.
 * If booking completed while abandoning, resolves receipt credentials safely.
 */
export async function abandonAndClearSession({
  abandonFn = abandonBookingIdempotency,
  statusFn = getBookingIdempotencyStatus,
  storage = null,
} = {}) {
  const session = readStoredSession(storage);
  if (!session || !session.idempotencyKey) {
    // Only if init never succeeded (no idempotencyKey exists), safe to clear initializing stub
    if (!session || session.state === 'initializing') {
      clearIdempotencySession(storage);
      return { action: 'cleared_uninitialized' };
    }
    return { action: 'no_session' };
  }

  const res = await abandonFn(session.idempotencyKey, session.recoveryToken);
  if (res?.status === 'already_completed') {
    const recovered = await statusFn(session.idempotencyKey, session.recoveryToken);
    if (recovered?.status === 'completed' && recovered?.bookingId && recovered?.receiptToken) {
      clearIdempotencySession(storage);
      return {
        action: 'already_completed',
        data: recovered,
      };
    }
  }

  clearIdempotencySession(storage);
  return {
    action: 'abandoned',
    message: res?.message || 'Previous enquiry cancelled. You may start a fresh enquiry.',
  };
}

export function resetInFlightInitForTest() {
  inFlightInitPromise = null;
}
