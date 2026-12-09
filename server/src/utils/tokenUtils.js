import crypto from 'node:crypto';
import { env } from '../config/env.js';

export function hashToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

export function generateReceiptTokenPair() {
  const token = crypto.randomBytes(32).toString('base64url');
  const hash = hashToken(token);
  return { token, hash };
}

export function verifyTokenHash(providedToken, storedHashHex) {
  if (!providedToken || !storedHashHex) return false;
  const candidateHex = hashToken(providedToken);
  const a = Buffer.from(candidateHex, 'hex');
  const b = Buffer.from(storedHashHex, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Resolves the HMAC secret for a specific receipt derivation key version.
 * Supports active secret and a 7-day previous-version fallback during key rotation.
 */
function resolveDerivationSecret(version, secretRegistry = null) {
  if (secretRegistry && typeof secretRegistry[version] === 'string' && secretRegistry[version]) {
    return secretRegistry[version];
  }
  if (version === env.receiptDerivationKeyVersion && env.receiptDerivationSecret) {
    return env.receiptDerivationSecret;
  }
  if (version !== env.receiptDerivationKeyVersion && env.receiptDerivationSecretPrevious) {
    return env.receiptDerivationSecretPrevious;
  }
  const err = new Error(`Receipt derivation secret unavailable for version "${version}".`);
  err.code = 'RECEIPT_SECRET_VERSION_UNAVAILABLE';
  err.status = 500;
  throw err;
}

/**
 * Deterministically derives a versioned HMAC-SHA256 receipt token and its SHA-256 hash.
 * Plaintext token is never stored in MongoDB; only hashToken(token) and version are persisted.
 */
export function deriveVersionedReceiptToken({
  bookingId,
  idempotencyKey,
  version = env.receiptDerivationKeyVersion,
  secretRegistry = null,
}) {
  if (!bookingId || !idempotencyKey) {
    throw new Error('bookingId and idempotencyKey are required for receipt token derivation.');
  }
  const safeVersion = String(version || 'v1').trim();
  const secret = resolveDerivationSecret(safeVersion, secretRegistry);
  const payload = `${safeVersion}:${String(bookingId).trim()}:${String(idempotencyKey).trim()}`;
  const hmac = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  const token = `${safeVersion}.${hmac}`;
  const hash = hashToken(token);
  return { token, hash, version: safeVersion };
}
