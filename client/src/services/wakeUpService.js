import apiClient from './apiClient.js';

/**
 * BIOVAULT Backend Wake-Up Service
 *
 * Lightweight, non-blocking background wake-up request designed for Render Free cold starts.
 *
 * Key guarantees:
 * - Triggers automatically on client load without blocking page rendering or UI interactivity.
 * - Deduplicates concurrent calls via single-flight Promise caching.
 * - Suppresses duplicate pings across SPA navigation once the backend is marked awake.
 * - Controlled retry on network drop/timeout with exponential backoff (capped at 2 retries, 3 total attempts).
 * - Distinguishes server process wake-up (HTTP 503 or 200) from database readiness (HTTP 200 ready:true).
 * - Zero user-facing disruptions or loading spinners.
 */

export const MAX_RETRIES = 2;
export const INITIAL_BACKOFF_MS = 2000;
export const WAKE_UP_PROBE_TIMEOUT_MS = 15000; // Dedicated 15s timeout for health probe
const SESSION_STORAGE_KEY = 'biovault_server_awake';

let inFlightPromise = null;
let wakeUpState = {
  status: 'idle', // 'idle' | 'in_progress' | 'awake' | 'failed'
  serverAwake: false,
  dbReady: false,
  attempts: 0,
};

function hasSessionAwakeFlag() {
  if (typeof window !== 'undefined' && window.sessionStorage) {
    try {
      return window.sessionStorage.getItem(SESSION_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  }
  return false;
}

function setSessionAwakeFlag() {
  if (typeof window !== 'undefined' && window.sessionStorage) {
    try {
      window.sessionStorage.setItem(SESSION_STORAGE_KEY, 'true');
    } catch {
      // Ignore sessionStorage exceptions (e.g. private mode)
    }
  }
}

async function executeWakeUp(attempt = 0, backoffMs = INITIAL_BACKOFF_MS) {
  wakeUpState.attempts = attempt + 1;
  wakeUpState.status = 'in_progress';

  try {
    const response = await apiClient.get('/health', {
      // Validate 200..299 AND 503 so degraded backend responses resolve rather than throw
      validateStatus: (status) => (status >= 200 && status < 300) || status === 503,
      timeout: WAKE_UP_PROBE_TIMEOUT_MS,
    });

    const isDbReady = response.status === 200 && response.data?.ready === true;
    wakeUpState.serverAwake = true;
    wakeUpState.dbReady = isDbReady;
    wakeUpState.status = 'awake';
    setSessionAwakeFlag();

    inFlightPromise = null;
    return {
      success: true,
      serverAwake: true,
      dbReady: isDbReady,
      httpStatus: response.status,
      attempts: wakeUpState.attempts,
    };
  } catch (error) {
    // If the server responded with an HTTP status code, the process is alive
    if (error.response && typeof error.response.status === 'number') {
      const isDbReady = error.response.status === 200 && error.response.data?.ready === true;
      wakeUpState.serverAwake = true;
      wakeUpState.dbReady = isDbReady;
      wakeUpState.status = 'awake';
      setSessionAwakeFlag();

      inFlightPromise = null;
      return {
        success: true,
        serverAwake: true,
        dbReady: isDbReady,
        httpStatus: error.response.status,
        attempts: wakeUpState.attempts,
      };
    }

    // No HTTP response was received (network timeout, connection drop, DNS failure)
    if (attempt < MAX_RETRIES) {
      const delay = (attempt + 1) * backoffMs;
      await new Promise((resolve) => setTimeout(resolve, delay));
      return executeWakeUp(attempt + 1, backoffMs);
    }

    // Max retries reached without an HTTP response
    wakeUpState.status = 'failed';
    wakeUpState.serverAwake = false;
    wakeUpState.dbReady = false;
    inFlightPromise = null;

    return {
      success: false,
      serverAwake: false,
      dbReady: false,
      error: error?.message || 'Network error / cold start timeout',
      attempts: wakeUpState.attempts,
    };
  }
}

/**
 * Initiates the background wake-up request.
 * Completely safe to call repeatedly: returns existing in-flight Promise or cached awake state.
 */
export function initiateBackendWakeUp(options = {}) {
  const { force = false, backoffMs = INITIAL_BACKOFF_MS } = options;

  // If already verified awake in this runtime or session, return immediately
  if (!force && (wakeUpState.serverAwake || hasSessionAwakeFlag())) {
    wakeUpState.serverAwake = true;
    wakeUpState.status = 'awake';
    return Promise.resolve({
      success: true,
      serverAwake: true,
      dbReady: wakeUpState.dbReady,
      cached: true,
      attempts: wakeUpState.attempts,
    });
  }

  // Deduplicate concurrent in-flight wake-up requests
  if (inFlightPromise) {
    return inFlightPromise;
  }

  inFlightPromise = executeWakeUp(0, backoffMs);
  return inFlightPromise;
}

export function getWakeUpState() {
  return { ...wakeUpState };
}

export function resetWakeUpState() {
  wakeUpState = {
    status: 'idle',
    serverAwake: false,
    dbReady: false,
    attempts: 0,
  };
  inFlightPromise = null;
  if (typeof window !== 'undefined' && window.sessionStorage) {
    try {
      window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
    } catch {
      // Ignore
    }
  }
}
