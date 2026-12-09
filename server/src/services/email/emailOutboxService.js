import crypto from 'node:crypto';
import { env } from '../../config/env.js';
import Booking from '../../models/Booking.js';
import EmailOutbox from '../../models/EmailOutbox.js';
import Enquiry from '../../models/Enquiry.js';
import { redactSecrets, sanitizeErrorCode, validateEmailConfig } from './emailService.js';
import { buildAdminBookingNotificationEmail } from './templates/adminBookingNotification.js';
import { buildContactEnquiryNotificationEmail } from './templates/contactEnquiryNotification.js';
import { buildCustomerBookingConfirmationEmail } from './templates/customerBookingConfirmation.js';

export const OUTBOX_MAX_ATTEMPTS = 8;
export const OUTBOX_MAX_AGE_MS = 72 * 60 * 60 * 1000; // 72 hours
export const OUTBOX_BASE_BACKOFF_SECONDS = Object.freeze([
  0,     // attempt 1: immediate
  30,    // attempt 2: 30 seconds
  120,   // attempt 3: 2 minutes
  600,   // attempt 4: 10 minutes
  1800,  // attempt 5: 30 minutes
  7200,  // attempt 6: 2 hours
  21600, // attempt 7: 6 hours
  43200, // attempt 8: 12 hours
]);

const PERMANENT_ERROR_CODES = new Set([
  'INVALID_RECIPIENT',
  'MISSING_CUSTOMER_EMAIL',
  'INVALID_SUBJECT',
  'EMPTY_CONTENT',
  'MISSING_FROM_ADDRESS',
  'UNAUTHORIZED',
  'INVALID_TOKEN',
  'APPS_SCRIPT_URL_UNAVAILABLE',
  'UNSUPPORTED_PROVIDER',
  'ENTITY_NOT_FOUND',
  'CONSENT_REVOKED',
  'EMAIL_NOT_CONFIGURED',
  'HTTP_400',
  'HTTP_401',
  'HTTP_403',
  'HTTP_404',
]);

/**
 * Redacts all known server secrets, bearer/query tokens, and stack traces
 * from error messages prior to storing diagnostics in MongoDB.
 */
export function sanitizeOutboxError(rawCode, rawMessage) {
  const code = sanitizeErrorCode(rawCode || 'SEND_FAILED') || 'SEND_FAILED';
  let clean = redactSecrets(typeof rawMessage === 'string' ? rawMessage : String(rawMessage || ''));

  if (env.sessionSecret) {
    clean = clean.split(env.sessionSecret).join('[REDACTED]');
  }
  if (env.receiptDerivationSecret) {
    clean = clean.split(env.receiptDerivationSecret).join('[REDACTED]');
  }

  // Strip potential tokens, authorization headers, and stack frames
  clean = clean
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
    .replace(/([?&](?:token|key|secret)=)[^&\s]+/gi, '$1[REDACTED]')
    .replace(/\r?\n\s*at\s+.*/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 450);

  return {
    code,
    message: clean || 'Email delivery failed.',
  };
}

/**
 * Classifies an email failure into 'permanent', 'quota', or 'retryable'.
 */
export function classifyOutboxError(rawCode, rawMessage = '') {
  const code = sanitizeErrorCode(rawCode || '').toUpperCase();
  const msg = String(rawMessage || '');

  if (
    code === 'QUOTA_EXCEEDED' ||
    /quota|daily limit|too many.*emails|rate limit.*gmail/i.test(msg)
  ) {
    return 'quota';
  }

  if (PERMANENT_ERROR_CODES.has(code)) {
    return 'permanent';
  }

  return 'retryable';
}

/**
 * Computes exponential backoff delay with +/-20% jitter,
 * or configurable quota deferral delay with +/-10% jitter.
 */
export function computeNextRetryDate({
  attemptCount,
  category = 'retryable',
  now = new Date(),
  quotaDelayMs = env.outboxQuotaRetryDelayMs,
  randomFn = Math.random,
}) {
  if (category === 'quota') {
    const baseMs = Math.max(60_000, Number(quotaDelayMs) || 6 * 60 * 60 * 1000);
    const jitter = 0.9 + randomFn() * 0.2;
    return new Date(now.getTime() + Math.round(baseMs * jitter));
  }

  const idx = Math.min(
    Math.max(1, Number(attemptCount) || 1),
    OUTBOX_BASE_BACKOFF_SECONDS.length - 1,
  );
  const baseMs = OUTBOX_BASE_BACKOFF_SECONDS[idx] * 1000;
  const jitter = 0.8 + randomFn() * 0.4; // +/- 20%
  return new Date(now.getTime() + Math.round(baseMs * jitter));
}

/**
 * Decides the next job state ('retry' or 'dead') on delivery failure.
 */
export function computeFailureTransition({
  job,
  rawCode,
  rawMessage,
  now = new Date(),
  quotaDelayMs = env.outboxQuotaRetryDelayMs,
  randomFn = Math.random,
}) {
  const { code, message } = sanitizeOutboxError(rawCode, rawMessage);
  const category = classifyOutboxError(code, message);
  const attemptCount = Number(job.attemptCount || 1);
  const maxAttempts = Number(job.maxAttempts || OUTBOX_MAX_ATTEMPTS);
  const expiresAtMs = job.expiresAt ? new Date(job.expiresAt).getTime() : Infinity;

  if (category === 'permanent') {
    return {
      status: 'dead',
      category,
      code,
      message,
      nextRetryAt: job.nextRetryAt || now,
      failedAt: now,
    };
  }

  if (attemptCount >= maxAttempts || now.getTime() >= expiresAtMs) {
    return {
      status: 'dead',
      category,
      code,
      message,
      nextRetryAt: job.nextRetryAt || now,
      failedAt: now,
    };
  }

  const candidateRetryAt = computeNextRetryDate({
    attemptCount,
    category,
    now,
    quotaDelayMs,
    randomFn,
  });

  if (candidateRetryAt.getTime() > expiresAtMs && attemptCount >= maxAttempts - 1) {
    return {
      status: 'dead',
      category,
      code,
      message,
      nextRetryAt: job.nextRetryAt || now,
      failedAt: now,
    };
  }

  return {
    status: 'retry',
    category,
    code,
    message,
    nextRetryAt: candidateRetryAt,
    failedAt: now,
  };
}

/**
 * Builds outbox job documents (zero customer PII/bodies) for a newly created Booking.
 * Returns [] if email provider is not configured so existing 'not_configured' flow is preserved.
 */
export function buildBookingOutboxJobDocs(
  booking,
  {
    emailConfig = validateEmailConfig(),
    now = new Date(),
    adminRecipient = env.bookingNotificationEmail || 'biovault26@gmail.com',
  } = {},
) {
  if (!emailConfig?.configured || !booking?._id || !booking?.bookingId) {
    return [];
  }

  const jobs = [];
  const expiresAt = new Date(now.getTime() + OUTBOX_MAX_AGE_MS);

  if (booking.emailConsent === true) {
    jobs.push({
      jobId: crypto.randomUUID(),
      dedupeKey: `booking_customer_confirmation:Booking:${booking.bookingId}`,
      jobType: 'booking_customer_confirmation',
      entityType: 'Booking',
      entityId: booking._id,
      entityReference: booking.bookingId,
      recipientRole: 'customer',
      status: 'pending',
      attemptCount: 0,
      maxAttempts: OUTBOX_MAX_ATTEMPTS,
      nextRetryAt: now,
      expiresAt,
      provider: emailConfig.provider || '',
    });
  }

  if (adminRecipient) {
    jobs.push({
      jobId: crypto.randomUUID(),
      dedupeKey: `booking_admin_notification:Booking:${booking.bookingId}`,
      jobType: 'booking_admin_notification',
      entityType: 'Booking',
      entityId: booking._id,
      entityReference: booking.bookingId,
      recipientRole: 'booking_admin',
      status: 'pending',
      attemptCount: 0,
      maxAttempts: OUTBOX_MAX_ATTEMPTS,
      nextRetryAt: now,
      expiresAt,
      provider: emailConfig.provider || '',
    });
  }

  return jobs;
}

/**
 * Builds outbox job document (zero PII/bodies) for a newly created Contact Enquiry.
 */
export function buildEnquiryOutboxJobDoc(
  enquiry,
  {
    emailConfig = validateEmailConfig(),
    now = new Date(),
  } = {},
) {
  if (!emailConfig?.configured || !emailConfig?.hasNotificationRecipient || !enquiry?._id || !enquiry?.enquiryReference) {
    return null;
  }

  return {
    jobId: crypto.randomUUID(),
    dedupeKey: `enquiry_admin_notification:Enquiry:${enquiry.enquiryReference}`,
    jobType: 'enquiry_admin_notification',
    entityType: 'Enquiry',
    entityId: enquiry._id,
    entityReference: enquiry.enquiryReference,
    recipientRole: 'enquiry_admin',
    status: 'pending',
    attemptCount: 0,
    maxAttempts: OUTBOX_MAX_ATTEMPTS,
    nextRetryAt: now,
    expiresAt: new Date(now.getTime() + OUTBOX_MAX_AGE_MS),
    provider: emailConfig.provider || '',
  };
}

/**
 * Dynamically fetches the permanent entity and reconstructs recipient + full email content
 * at delivery time so PII and HTML bodies are never duplicated inside EmailOutbox.
 */
export async function reconstructOutboxEmail(
  job,
  {
    BookingModel = Booking,
    EnquiryModel = Enquiry,
    configOverride = null,
    adminNotificationEmail = env.bookingNotificationEmail,
    emailFrom = env.emailFrom || (env.emailUser ? `BIOVAULT <${env.emailUser}>` : ''),
    emailReplyTo = env.emailReplyTo || 'biovault26@gmail.com',
  } = {},
) {
  const emailConfig = configOverride || validateEmailConfig();
  if (!emailConfig?.configured) {
    return {
      ok: false,
      code: sanitizeErrorCode(emailConfig?.missing?.[0] || 'EMAIL_NOT_CONFIGURED'),
      error: 'Email service is not configured.',
    };
  }

  if (job.entityType === 'Booking') {
    const booking = await BookingModel.findById(job.entityId).lean();
    if (!booking) {
      return {
        ok: false,
        code: 'ENTITY_NOT_FOUND',
        error: `Permanent booking ${job.entityReference} no longer exists.`,
      };
    }

    if (job.recipientRole === 'customer') {
      if (booking.emailConsent !== true) {
        return {
          ok: false,
          code: 'CONSENT_REVOKED',
          error: 'Customer email consent is disabled for this booking.',
        };
      }
      if (!booking.email || !String(booking.email).trim()) {
        return {
          ok: false,
          code: 'MISSING_CUSTOMER_EMAIL',
          error: 'Customer email address is missing on the permanent booking record.',
        };
      }
      const { subject, html, text } = buildCustomerBookingConfirmationEmail(booking);
      return {
        ok: true,
        provider: emailConfig.provider,
        emailParams: {
          to: booking.email,
          subject,
          html,
          text,
          from: emailFrom,
          replyTo: emailReplyTo,
          idempotencyKey: job.jobId,
        },
      };
    }

    if (job.recipientRole === 'booking_admin') {
      const to = adminNotificationEmail || 'biovault26@gmail.com';
      const { subject, html, text } = buildAdminBookingNotificationEmail(booking);
      return {
        ok: true,
        provider: emailConfig.provider,
        emailParams: {
          to,
          subject,
          html,
          text,
          from: emailFrom,
          replyTo: emailReplyTo,
          idempotencyKey: job.jobId,
        },
      };
    }
  }

  if (job.entityType === 'Enquiry') {
    const enquiry = await EnquiryModel.findById(job.entityId).lean();
    if (!enquiry) {
      return {
        ok: false,
        code: 'ENTITY_NOT_FOUND',
        error: `Permanent enquiry ${job.entityReference} no longer exists.`,
      };
    }

    const to = adminNotificationEmail || '';
    if (!to) {
      return {
        ok: false,
        code: 'INVALID_RECIPIENT',
        error: 'Enquiry notification recipient email is not configured.',
      };
    }

    const { subject, html, text } = buildContactEnquiryNotificationEmail(enquiry);
    return {
      ok: true,
      provider: emailConfig.provider,
      emailParams: {
        to,
        subject,
        html,
        text,
        from: emailFrom,
        replyTo: emailReplyTo,
        idempotencyKey: job.jobId,
      },
    };
  }

  return {
    ok: false,
    code: 'UNSUPPORTED_ENTITY_TYPE',
    error: `Unsupported outbox entity type: ${job.entityType}`,
  };
}

/**
 * Synchronizes existing Booking / Enquiry notification statuses AFTER an outbox transition
 * has been committed safely by the leaseholder.
 */
export async function syncParentNotificationStatus(
  job,
  { status, code = '', sentAt = null },
  { BookingModel = Booking, EnquiryModel = Enquiry } = {},
) {
  if (!job?.entityId) return;

  if (job.entityType === 'Booking') {
    const isCustomer = job.recipientRole === 'customer';
    const update = {};

    if (isCustomer) {
      if (status === 'sent') {
        update.emailNotificationStatus = 'sent';
        update.customerEmailSentAt = sentAt || new Date();
        update.customerEmailErrorCode = '';
      } else if (status === 'retry') {
        update.emailNotificationStatus = 'pending';
        update.customerEmailErrorCode = sanitizeErrorCode(code);
      } else if (status === 'dead') {
        update.emailNotificationStatus = code === 'CONSENT_REVOKED' ? 'skipped' : 'failed';
        update.customerEmailErrorCode = code === 'CONSENT_REVOKED' ? '' : sanitizeErrorCode(code);
      } else if (status === 'pending') {
        update.emailNotificationStatus = 'pending';
        update.customerEmailErrorCode = '';
      }
    } else {
      if (status === 'sent') {
        update.internalNotificationStatus = 'sent';
        update.adminEmailSentAt = sentAt || new Date();
        update.adminEmailErrorCode = '';
      } else if (status === 'retry') {
        update.internalNotificationStatus = 'pending';
        update.adminEmailErrorCode = sanitizeErrorCode(code);
      } else if (status === 'dead') {
        update.internalNotificationStatus = 'failed';
        update.adminEmailErrorCode = sanitizeErrorCode(code);
      } else if (status === 'pending') {
        update.internalNotificationStatus = 'pending';
        update.adminEmailErrorCode = '';
      }
    }

    if (Object.keys(update).length > 0) {
      await BookingModel.updateOne({ _id: job.entityId }, { $set: update });
    }
    return;
  }

  if (job.entityType === 'Enquiry') {
    const update = {};
    if (status === 'sent') {
      update.notificationStatus = 'sent';
      update.notificationSentAt = sentAt || new Date();
      update.notificationErrorCode = '';
    } else if (status === 'retry') {
      update.notificationStatus = 'pending';
      update.notificationErrorCode = sanitizeErrorCode(code);
    } else if (status === 'dead') {
      update.notificationStatus = 'failed';
      update.notificationErrorCode = sanitizeErrorCode(code);
    } else if (status === 'pending') {
      update.notificationStatus = 'pending';
      update.notificationErrorCode = '';
    }

    if (Object.keys(update).length > 0) {
      await EnquiryModel.updateOne({ _id: job.entityId }, { $set: update });
    }
  }
}

export { EmailOutbox };
