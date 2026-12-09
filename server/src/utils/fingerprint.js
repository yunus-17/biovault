import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { sanitizeString } from './sanitize.js';

/**
 * Recursively sorts object keys and canonicalizes primitive values
 * to produce deterministic byte-for-byte JSON serialization across all nesting depths.
 */
export function canonicalizeValue(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string') return value.trim().normalize('NFKC');
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'boolean') return value;
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) {
    return value.map(canonicalizeValue);
  }
  if (typeof value === 'object') {
    const sorted = {};
    for (const key of Object.keys(value).sort()) {
      sorted[key] = canonicalizeValue(value[key]);
    }
    return sorted;
  }
  return String(value);
}

/**
 * Normalizes and deterministically aggregates service line items.
 * Duplicate service IDs/slugs have their integer quantities summed,
 * and lines are sorted canonically by canonical service identifier.
 */
export function normalizeBookingServices(body = {}) {
  const rawList =
    Array.isArray(body.services) && body.services.length > 0
      ? body.services
      : body.serviceId || body.serviceSlug
        ? [
            {
              serviceId: body.serviceId,
              serviceSlug: body.serviceSlug,
              quantity: body.quantity,
            },
          ]
        : [];

  const aggregated = new Map();

  for (const item of rawList) {
    if (!item || typeof item !== 'object') continue;
    const rawId = sanitizeString(item.serviceId || '', 80);
    const rawSlug = sanitizeString(item.serviceSlug || '', 160).toLowerCase();
    const isValidObjectId = Boolean(rawId && mongoose.Types.ObjectId.isValid(rawId));
    const canonicalId = isValidObjectId ? rawId.toLowerCase() : rawSlug || rawId.toLowerCase();
    if (!canonicalId) continue;

    const rawQty = Number(item.quantity);
    const qty = Number.isFinite(rawQty) ? Math.floor(rawQty) : NaN;

    const existing = aggregated.get(canonicalId);
    if (existing) {
      existing.quantity =
        Number.isInteger(existing.quantity) && Number.isInteger(qty)
          ? existing.quantity + qty
          : qty;
      if (!existing.serviceId && isValidObjectId) existing.serviceId = rawId;
      if (!existing.serviceSlug && rawSlug) existing.serviceSlug = rawSlug;
    } else {
      aggregated.set(canonicalId, {
        canonicalId,
        serviceId: isValidObjectId ? rawId : '',
        serviceSlug: rawSlug,
        quantity: qty,
      });
    }
  }

  return Array.from(aggregated.values()).sort((a, b) =>
    a.canonicalId.localeCompare(b.canonicalId),
  );
}

/**
 * Builds the canonical object representing every meaningful customer-controlled
 * booking enquiry field (excluding server-generated values, honeypot, and mutable prices).
 */
export function buildCanonicalBookingPayload(body = {}) {
  const normalizedServices = normalizeBookingServices(body).map((item) => ({
    serviceId: item.canonicalId,
    quantity: item.quantity,
  }));

  const rawDate =
    body.preferredDate === undefined ||
    body.preferredDate === null ||
    String(body.preferredDate).trim() === ''
      ? null
      : String(body.preferredDate).trim().slice(0, 10);

  const rawTime =
    body.preferredTime === undefined ||
    body.preferredTime === null ||
    String(body.preferredTime).trim() === ''
      ? null
      : String(body.preferredTime).trim().toLowerCase();

  return canonicalizeValue({
    additionalRequirements: sanitizeString(body.additionalRequirements, 1500),
    customerName: sanitizeString(body.customerName, 120),
    email: sanitizeString(body.email, 160).toLowerCase(),
    emailConsent: body.emailConsent === true,
    location: sanitizeString(body.location, 200),
    organisation: sanitizeString(body.organisation, 160),
    phone: sanitizeString(body.phone, 30),
    preferredDate: rawDate,
    preferredTime: rawTime,
    sampleDescription: sanitizeString(body.sampleDescription, 1000),
    sampleType: sanitizeString(body.sampleType, 120),
    services: normalizedServices,
    whatsappConsent: body.whatsappConsent === true,
  });
}

/**
 * Computes a deterministic SHA-256 hex fingerprint for a customer booking request.
 */
export function computeCanonicalBookingFingerprint(body = {}) {
  const canonical = buildCanonicalBookingPayload(body);
  const serialized = JSON.stringify(canonical);
  return crypto.createHash('sha256').update(serialized).digest('hex');
}
