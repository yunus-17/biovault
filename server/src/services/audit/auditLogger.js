import AuditLog from '../../models/AuditLog.js';
import { sanitizeString } from '../../utils/sanitize.js';

/**
 * Explicit allowlist of metadata keys permitted in audit log entries.
 * Prevents accidental persistence of passwords, tokens, secrets, or customer PII.
 */
export const ALLOWED_AUDIT_METADATA_KEYS = new Set([
  'fromStatus',
  'toStatus',
  'notesUpdated',
  'fieldsUpdated',
  'isActive',
  'direction',
  'itemCount',
  'category',
  'storageProvider',
  'revokedSessionCount',
  'reason',
  'slug',
  'format',
  'rowCount',
  'jobId',
  'jobType',
  'entityReference',
  'previousStatus',
  'force',
  'bookingCount',
  'enquiryCount',
  'anonymizedReference',
  'affectedBookings',
  'affectedEnquiries',
  'deletedCount',
  'deletedIdsSample',
  'deletedAction',
  'deletedActor',
  'hadVideo',
  'hasVideo',
  'videoMimeType',
  'videoFileSize',
]);

/**
 * Sanitize metadata against the explicit allowlist.
 * Returns null if no allowed keys remain.
 */
export function sanitizeAuditMetadata(rawMetadata) {
  if (!rawMetadata || typeof rawMetadata !== 'object' || Array.isArray(rawMetadata)) {
    return null;
  }

  const clean = {};
  for (const [key, value] of Object.entries(rawMetadata)) {
    if (!ALLOWED_AUDIT_METADATA_KEYS.has(key)) continue;

    if (Array.isArray(value)) {
      clean[key] = value
        .slice(0, 25)
        .map((item) => sanitizeString(String(item), 60))
        .filter(Boolean);
    } else if (typeof value === 'boolean' || typeof value === 'number') {
      clean[key] = value;
    } else if (value !== null && value !== undefined) {
      clean[key] = sanitizeString(String(value), 160);
    }
  }

  return Object.keys(clean).length > 0 ? clean : null;
}

/**
 * Extract safe request context (IP and capped User-Agent) without session/CSRF secrets.
 */
export function extractRequestContext(request) {
  if (!request) return { ipAddress: '', userAgent: '' };
  const rawIp = request.ip || request.socket?.remoteAddress || '';
  const rawUa = request.headers?.['user-agent'] || '';
  return {
    ipAddress: sanitizeString(String(rawIp), 64),
    userAgent: sanitizeString(String(rawUa), 300),
  };
}

/**
 * Safe awaited audit-write helper.
 * Must be called AFTER a primary operation succeeds (or on auth failure).
 * Never throws or rolls back primary operations; reports write errors via structured logging.
 */
export async function recordAuditEvent({
  request = null,
  adminId = null,
  adminUsername = '',
  action,
  resourceType = 'auth',
  resourceId = null,
  summary,
  metadata = null,
  success = true,
  session = null,
  throwOnError = false,
}) {
  try {
    const resolvedAdminId = adminId || request?.admin?.id || request?.session?.adminId || null;
    const resolvedUsername =
      adminUsername || request?.admin?.username || request?.session?.adminUsername || 'anonymous';

    const { ipAddress, userAgent } = extractRequestContext(request);
    const cleanMetadata = sanitizeAuditMetadata(metadata);

    await AuditLog.create(
      [
        {
          adminId: resolvedAdminId,
          adminUsername: sanitizeString(String(resolvedUsername), 60).toLowerCase() || 'anonymous',
          action,
          resourceType,
          resourceId: resourceId !== null && resourceId !== undefined ? sanitizeString(String(resourceId), 120) : null,
          summary: sanitizeString(String(summary || action), 500),
          metadata: cleanMetadata,
          ipAddress,
          userAgent,
          success: Boolean(success),
        },
      ],
      session ? { session } : undefined,
    );
  } catch (err) {
    console.error(
      '[audit] AUDIT_WRITE_FAILED',
      JSON.stringify({
        timestamp: new Date().toISOString(),
        action,
        resourceType,
        resourceId: resourceId || null,
        adminId: adminId || request?.admin?.id || null,
        error: err?.message || 'Unknown audit write error',
      }),
    );
    if (throwOnError) {
      throw err;
    }
  }
}
