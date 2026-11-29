import { Resend } from 'resend';
import { env } from '../../config/env.js';
import { buildCustomerBookingConfirmationEmail } from './templates/customerBookingConfirmation.js';
import { buildAdminBookingNotificationEmail } from './templates/adminBookingNotification.js';

let cachedClient = null;
let cachedKey = '';

/**
 * Validates that the required server-side Resend configuration is present.
 * Never returns or logs the API key value.
 */
export function validateEmailConfig() {
  const missing = [];
  if (!env.resendApiKey) missing.push('RESEND_API_KEY');
  if (!env.emailFrom) missing.push('EMAIL_FROM');

  return {
    configured: missing.length === 0,
    missing,
    hasReplyTo: Boolean(env.emailReplyTo),
    hasNotificationRecipient: Boolean(env.bookingNotificationEmail),
  };
}

/**
 * Lazily initializes and returns a Resend client using the backend API key,
 * or null if RESEND_API_KEY is not configured.
 */
export function getResendClient() {
  if (!env.resendApiKey) {
    return null;
  }
  if (!cachedClient || cachedKey !== env.resendApiKey) {
    cachedClient = new Resend(env.resendApiKey);
    cachedKey = env.resendApiKey;
  }
  return cachedClient;
}

/**
 * Reusable transactional email sender backed by Resend.
 * Returns structured { success, id, code, error } and never throws or exposes secrets.
 */
export async function sendEmail({
  to,
  subject,
  html,
  text,
  from = env.emailFrom,
  replyTo = env.emailReplyTo || undefined,
  attachments,
} = {}) {
  const config = validateEmailConfig();
  if (!env.resendApiKey) {
    return {
      success: false,
      id: null,
      code: 'MISSING_API_KEY',
      error: 'Email service is not configured: RESEND_API_KEY is missing.',
    };
  }

  const resolvedFrom = typeof from === 'string' ? from.trim() : '';
  if (!resolvedFrom) {
    return {
      success: false,
      id: null,
      code: 'MISSING_FROM_ADDRESS',
      error: `Email service is not configured: ${config.missing.join(', ') || 'EMAIL_FROM'} is missing.`,
    };
  }

  const recipients = Array.isArray(to)
    ? to.map((item) => String(item || '').trim()).filter(Boolean)
    : [String(to || '').trim()].filter(Boolean);

  if (recipients.length === 0) {
    return {
      success: false,
      id: null,
      code: 'INVALID_RECIPIENT',
      error: 'At least one recipient email address is required.',
    };
  }

  const resolvedSubject = typeof subject === 'string' ? subject.trim() : '';
  if (!resolvedSubject) {
    return {
      success: false,
      id: null,
      code: 'INVALID_SUBJECT',
      error: 'Email subject is required.',
    };
  }

  if (!html && !text) {
    return {
      success: false,
      id: null,
      code: 'EMPTY_CONTENT',
      error: 'Email must include html or text content.',
    };
  }

  try {
    const client = getResendClient();
    const payload = {
      from: resolvedFrom,
      to: recipients.length === 1 ? recipients[0] : recipients,
      subject: resolvedSubject,
      ...(replyTo ? { replyTo } : {}),
      ...(html ? { html } : {}),
      ...(text ? { text } : {}),
      ...(Array.isArray(attachments) && attachments.length > 0 ? { attachments } : {}),
    };

    const { data, error } = await client.emails.send(payload);

    if (error) {
      return {
        success: false,
        id: null,
        code: error.name || 'RESEND_API_ERROR',
        error: error.message || 'Resend API rejected the email request.',
      };
    }

    return {
      success: true,
      id: data?.id || null,
      code: null,
      error: null,
    };
  } catch (err) {
    return {
      success: false,
      id: null,
      code: 'EMAIL_SEND_EXCEPTION',
      error: err?.message ? String(err.message) : 'Unexpected error while sending email.',
    };
  }
}

function sanitizeErrorCode(code) {
  if (!code) return '';
  return String(code).replace(/[^A-Za-z0-9_.-]/g, '').slice(0, 64);
}

/**
 * Dispatches customer confirmation and BIOVAULT internal notification independently
 * after booking persistence. Never throws and never exposes secrets.
 */
export async function dispatchBookingNotifications(booking, { sender = sendEmail } = {}) {
  const config = validateEmailConfig();
  const hasCustomerConsent = Boolean(booking?.emailConsent);

  const outcome = {
    emailNotificationStatus: hasCustomerConsent
      ? config.configured
        ? 'pending'
        : 'not_configured'
      : 'skipped',
    internalNotificationStatus:
      config.configured && env.bookingNotificationEmail ? 'pending' : 'not_configured',
    customerEmailSentAt: null,
    adminEmailSentAt: null,
    customerEmailErrorCode: '',
    adminEmailErrorCode: '',
  };

  if (!config.configured) {
    return outcome;
  }

  const tasks = [];

  if (hasCustomerConsent && booking?.email) {
    tasks.push(
      (async () => {
        try {
          const { subject, html, text } = buildCustomerBookingConfirmationEmail(booking);
          const result = await sender({
            to: booking.email,
            subject,
            html,
            text,
          });
          if (result?.success) {
            outcome.emailNotificationStatus = 'sent';
            outcome.customerEmailSentAt = new Date();
          } else {
            outcome.emailNotificationStatus = 'failed';
            outcome.customerEmailErrorCode = sanitizeErrorCode(result?.code || 'SEND_FAILED');
          }
        } catch (err) {
          outcome.emailNotificationStatus = 'failed';
          outcome.customerEmailErrorCode = sanitizeErrorCode(err?.code || 'DISPATCH_EXCEPTION');
        }
      })(),
    );
  } else if (hasCustomerConsent && !booking?.email) {
    outcome.emailNotificationStatus = 'failed';
    outcome.customerEmailErrorCode = 'MISSING_CUSTOMER_EMAIL';
  }

  if (env.bookingNotificationEmail) {
    tasks.push(
      (async () => {
        try {
          const { subject, html, text } = buildAdminBookingNotificationEmail(booking);
          const result = await sender({
            to: env.bookingNotificationEmail,
            subject,
            html,
            text,
          });
          if (result?.success) {
            outcome.internalNotificationStatus = 'sent';
            outcome.adminEmailSentAt = new Date();
          } else {
            outcome.internalNotificationStatus = 'failed';
            outcome.adminEmailErrorCode = sanitizeErrorCode(result?.code || 'SEND_FAILED');
          }
        } catch (err) {
          outcome.internalNotificationStatus = 'failed';
          outcome.adminEmailErrorCode = sanitizeErrorCode(err?.code || 'DISPATCH_EXCEPTION');
        }
      })(),
    );
  }

  await Promise.allSettled(tasks);
  return outcome;
}
