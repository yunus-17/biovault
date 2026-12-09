export const RECEIPT_TOKEN_STORAGE_PREFIX = 'biovault_receipt_access:';
export const DEFAULT_RECEIPT_TAB_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours tab-scoped lifetime

function getSessionStorage(customStorage = null) {
  if (customStorage) return customStorage;
  if (typeof window !== 'undefined' && window.sessionStorage) {
    return window.sessionStorage;
  }
  return null;
}

function getStorageKey(bookingId) {
  return `${RECEIPT_TOKEN_STORAGE_PREFIX}${String(bookingId || '').trim().toUpperCase()}`;
}

/**
 * Removes expired receipt tokens and any tokens belonging to other booking IDs
 * from tab-scoped sessionStorage.
 */
export function clearStaleReceiptTokens({
  keepBookingId = null,
  storageObj = null,
  nowMs = Date.now(),
} = {}) {
  const storage = getSessionStorage(storageObj);
  if (!storage || typeof storage.key !== 'function' || typeof storage.length !== 'number') {
    return;
  }

  const keepKey = keepBookingId ? getStorageKey(keepBookingId) : null;
  const keysToRemove = [];

  for (let i = 0; i < storage.length; i += 1) {
    const k = storage.key(i);
    if (!k || !k.startsWith(RECEIPT_TOKEN_STORAGE_PREFIX)) continue;

    if (keepKey && k !== keepKey) {
      keysToRemove.push(k);
      continue;
    }

    try {
      const parsed = JSON.parse(storage.getItem(k) || 'null');
      if (!parsed || typeof parsed.expiresAt !== 'number' || parsed.expiresAt <= nowMs) {
        keysToRemove.push(k);
      }
    } catch {
      keysToRemove.push(k);
    }
  }

  for (const k of keysToRemove) {
    try {
      storage.removeItem(k);
    } catch {
      // Ignore storage removal errors
    }
  }
}

export function saveTabReceiptToken(
  bookingId,
  token,
  { storageObj = null, ttlMs = DEFAULT_RECEIPT_TAB_TTL_MS, nowMs = Date.now() } = {},
) {
  const storage = getSessionStorage(storageObj);
  if (!storage || !bookingId || !token) return;

  clearStaleReceiptTokens({ keepBookingId: bookingId, storageObj: storage, nowMs });

  try {
    storage.setItem(
      getStorageKey(bookingId),
      JSON.stringify({
        token: String(token),
        expiresAt: nowMs + ttlMs,
      }),
    );
  } catch {
    // Ignore quota or restricted sessionStorage exceptions
  }
}

export function readTabReceiptToken(
  bookingId,
  { storageObj = null, nowMs = Date.now() } = {},
) {
  const storage = getSessionStorage(storageObj);
  if (!storage || !bookingId) return '';

  const key = getStorageKey(bookingId);
  try {
    const raw = storage.getItem(key);
    if (!raw) return '';
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.token !== 'string' || typeof parsed.expiresAt !== 'number') {
      storage.removeItem(key);
      return '';
    }
    if (parsed.expiresAt <= nowMs) {
      storage.removeItem(key);
      return '';
    }
    return parsed.token;
  } catch {
    return '';
  }
}

export function removeTabReceiptToken(bookingId, { storageObj = null } = {}) {
  const storage = getSessionStorage(storageObj);
  if (!storage || !bookingId) return;
  try {
    storage.removeItem(getStorageKey(bookingId));
  } catch {
    // Ignore storage removal errors
  }
}

/**
 * Extracts a receipt token from URL fragment (#token=...), legacy query (?token=...),
 * or tab-scoped sessionStorage (on same-tab F5 refresh after URL sanitization).
 * Always sanitizes visible URL tokens via history.replaceState and purges stale booking tokens.
 */
export function extractAndSanitizeReceiptToken(
  optionsOrLocation = {},
  maybeHistory = null,
) {
  const isOptionsObj =
    optionsOrLocation &&
    typeof optionsOrLocation === 'object' &&
    ('bookingId' in optionsOrLocation ||
      'locationObj' in optionsOrLocation ||
      'storageObj' in optionsOrLocation);

  const {
    bookingId = '',
    locationObj = isOptionsObj
      ? optionsOrLocation.locationObj ?? (typeof window !== 'undefined' ? window.location : null)
      : optionsOrLocation ?? (typeof window !== 'undefined' ? window.location : null),
    historyObj = isOptionsObj
      ? optionsOrLocation.historyObj ?? (typeof window !== 'undefined' ? window.history : null)
      : maybeHistory ?? (typeof window !== 'undefined' ? window.history : null),
    storageObj = isOptionsObj ? optionsOrLocation.storageObj ?? null : null,
    ttlMs = isOptionsObj && optionsOrLocation.ttlMs ? optionsOrLocation.ttlMs : DEFAULT_RECEIPT_TAB_TTL_MS,
    nowMs = isOptionsObj && typeof optionsOrLocation.nowMs === 'number' ? optionsOrLocation.nowMs : Date.now(),
  } = isOptionsObj ? optionsOrLocation : {};

  if (!locationObj) {
    return bookingId ? readTabReceiptToken(bookingId, { storageObj, nowMs }) : '';
  }

  const rawHash = typeof locationObj.hash === 'string' ? locationObj.hash.replace(/^#/, '') : '';
  const hashParams = new URLSearchParams(rawHash);
  const fragmentToken = (hashParams.get('token') || '').trim();

  const rawSearch = typeof locationObj.search === 'string' ? locationObj.search : '';
  const queryParams = new URLSearchParams(rawSearch);
  const queryToken = (queryParams.get('token') || '').trim();

  const urlToken = fragmentToken || queryToken;

  if (urlToken) {
    if (historyObj && typeof historyObj.replaceState === 'function') {
      const cleanPath = locationObj.pathname || '/';
      try {
        historyObj.replaceState(null, '', cleanPath);
      } catch {
        // Ignore replaceState failures in restricted environments
      }
    }
    if (bookingId) {
      saveTabReceiptToken(bookingId, urlToken, { storageObj, ttlMs, nowMs });
    }
    return urlToken;
  }

  if (bookingId) {
    clearStaleReceiptTokens({ keepBookingId: bookingId, storageObj, nowMs });
    return readTabReceiptToken(bookingId, { storageObj, nowMs });
  }

  return '';
}
