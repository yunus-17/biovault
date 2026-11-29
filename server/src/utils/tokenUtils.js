import crypto from 'node:crypto';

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
