import nodemailer from 'nodemailer';
import { Resend } from 'resend';
import { env } from '../../config/env.js';
import { buildCustomerBookingConfirmationEmail } from './templates/customerBookingConfirmation.js';
import { buildAdminBookingNotificationEmail } from './templates/adminBookingNotification.js';

let cachedNodemailerTransporter = null;
let cachedNodemailerKey = '';

let cachedResendClient = null;
let cachedResendKey = '';

let mockNodemailerTransporter = null;
let mockResendClient = null;
let mockAppsScriptDispatcher = null;

/**
 * For testing purposes: set mock Nodemailer transporter.
 */
export function setMockNodemailerTransporter(mock) {
  mockNodemailerTransporter = mock;
}

/**
 * For testing purposes: set mock Resend client.
 */
export function setMockResendClient(mock) {
  mockResendClient = mock;
}

/**
 * For testing purposes: set mock Google Apps Script dispatcher.
 */
export function setMockAppsScriptDispatcher(mock) {
  mockAppsScriptDispatcher = mock;
}

/**
 * Redact sensitive credentials from error messages.
 */
export function redactSecrets(message = '') {
  if (!message || typeof message !== 'string') return '';
  let clean = message;
  if (env.emailAppPassword) {
    clean = clean.split(env.emailAppPassword).join('[REDACTED]');
  }
  if (env.resendApiKey) {
    clean = clean.split(env.resendApiKey).join('[REDACTED]');
  }
  if (env.appsScriptApiToken) {
    clean = clean.split(env.appsScriptApiToken).join('[REDACTED]');
  }
  return clean;
}

/**
 * Sanitize error code strings for safe logging and database storage.
 */
export function sanitizeErrorCode(code) {
  if (!code) return '';
  return String(code).replace(/[^A-Za-z0-9_.-]/g, '').slice(0, 64);
}

/**
 * Resolves the active email provider ('apps_script' | 'gmail' | 'resend' | 'none' | other).
 */
export function resolveActiveProvider(overrideProvider = env.emailProvider) {
  const p = String(overrideProvider ?? '').trim().toLowerCase();
  if (p === 'apps_script' || p === 'gas' || p === 'google_apps_script') return 'apps_script';
  if (p === 'gmail' || p === 'smtp') return 'gmail';
  if (p === 'resend') return 'resend';
  if (p) return p;

  // Auto-detection if EMAIL_PROVIDER is not explicitly specified
  if (env.appsScriptUrl && env.appsScriptApiToken) return 'apps_script';
  if (env.emailUser && env.emailAppPassword) return 'gmail';
  if (env.resendApiKey) return 'resend';
  return 'none';
}

/**
 * Validates that the required server-side email configuration is present
 * based on the resolved active provider. Never logs or returns secret values.
 */
export function validateEmailConfig(overrideProvider = env.emailProvider) {
  const provider = resolveActiveProvider(overrideProvider);
  const missing = [];

  if (provider === 'apps_script') {
    if (!mockAppsScriptDispatcher) {
      if (!env.appsScriptUrl) missing.push('APPS_SCRIPT_URL');
      if (!env.appsScriptApiToken) missing.push('APPS_SCRIPT_API_TOKEN');
    }
    if (!env.emailFrom && !env.emailUser && !mockAppsScriptDispatcher) missing.push('EMAIL_FROM');
  } else if (provider === 'gmail') {
    if (!mockNodemailerTransporter) {
      if (!env.emailUser) missing.push('EMAIL_USER');
      if (!env.emailAppPassword) missing.push('EMAIL_APP_PASSWORD');
    }
    if (!env.emailFrom && !env.emailUser && !mockNodemailerTransporter) missing.push('EMAIL_FROM');
  } else if (provider === 'resend') {
    if (!mockResendClient) {
      if (!env.resendApiKey) missing.push('RESEND_API_KEY');
    }
    if (!env.emailFrom && !mockResendClient) missing.push('EMAIL_FROM');
  } else if (provider === 'none') {
    missing.push('EMAIL_PROVIDER');
  } else {
    missing.push('INVALID_PROVIDER');
  }

  return {
    configured: missing.length === 0,
    provider,
    missing,
    hasReplyTo: Boolean(env.emailReplyTo),
    hasNotificationRecipient: Boolean(env.bookingNotificationEmail),
  };
}

/**
 * Lazily initializes and returns a Nodemailer transporter for Gmail SMTP,
 * or null if Gmail credentials are not configured.
 */
export function getNodemailerTransporter() {
  if (mockNodemailerTransporter) {
    return mockNodemailerTransporter;
  }
  if (!env.emailUser || !env.emailAppPassword) {
    return null;
  }
  const cacheKey = `${env.emailUser}:${env.emailAppPassword}`;
  if (!cachedNodemailerTransporter || cachedNodemailerKey !== cacheKey) {
    cachedNodemailerTransporter = nodemailer.createTransport({
      host: 'smtp.gmail.com',
      port: 465,
      secure: true,
      auth: {
        user: env.emailUser,
        pass: env.emailAppPassword,
      },
    });
    cachedNodemailerKey = cacheKey;
  }
  return cachedNodemailerTransporter;
}

/**
 * Lazily initializes and returns a Resend client using the backend API key,
 * or null if RESEND_API_KEY is not configured.
 */
export function getResendClient() {
  if (mockResendClient) {
    return mockResendClient;
  }
  if (!env.resendApiKey) {
    return null;
  }
  if (!cachedResendClient || cachedResendKey !== env.resendApiKey) {
    cachedResendClient = new Resend(env.resendApiKey);
    cachedResendKey = env.resendApiKey;
  }
  return cachedResendClient;
}

/**
 * Provider-independent transactional email sender supporting Gmail SMTP and Resend.
 * Returns structured { success, id, code, error } and never throws or exposes secrets.
 */
export async function sendEmail({
  to,
  subject,
  html,
  text,
  from = env.emailFrom || (env.emailUser ? `BIOVAULT <${env.emailUser}>` : ''),
  replyTo = env.emailReplyTo || undefined,
  attachments,
  idempotencyKey,
  provider: providerOverride,
} = {}) {
  const config = validateEmailConfig(providerOverride);

  if (!config.configured) {
    const primaryError =
      config.provider === 'none'
        ? 'Email service is not configured: no active provider credentials.'
        : config.missing.includes('INVALID_PROVIDER')
          ? `Unsupported email provider: '${config.provider}'. Supported providers are 'apps_script', 'gmail', and 'resend'.`
          : `Email service is not configured: missing ${config.missing.join(', ')} for provider '${config.provider}'.`;

    return {
      success: false,
      id: null,
      code: sanitizeErrorCode(config.missing[0] || 'EMAIL_NOT_CONFIGURED'),
      error: primaryError,
    };
  }

  const resolvedFrom = typeof from === 'string' ? from.trim() : '';
  if (!resolvedFrom) {
    return {
      success: false,
      id: null,
      code: 'MISSING_FROM_ADDRESS',
      error: 'Email sender address (from) is required.',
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

  // Dispatch via resolved provider without silent fallback to another provider on failure
  if (config.provider === 'gmail') {
    try {
      const transporter = getNodemailerTransporter();
      if (!transporter) {
        return {
          success: false,
          id: null,
          code: 'SMTP_TRANSPORTER_UNAVAILABLE',
          error: 'Gmail SMTP transporter is not available.',
        };
      }

      const mailOptions = {
        from: resolvedFrom,
        to: recipients.length === 1 ? recipients[0] : recipients,
        subject: resolvedSubject,
        ...(replyTo ? { replyTo } : {}),
        ...(html ? { html } : {}),
        ...(text ? { text } : {}),
        ...(Array.isArray(attachments) && attachments.length > 0 ? { attachments } : {}),
      };

      const info = await transporter.sendMail(mailOptions);

      return {
        success: true,
        id: info?.messageId || null,
        code: null,
        error: null,
      };
    } catch (err) {
      const cleanError = redactSecrets(err?.message ? String(err.message) : 'SMTP transmission error.');
      return {
        success: false,
        id: null,
        code: sanitizeErrorCode(err?.code || 'SMTP_SEND_FAILED'),
        error: cleanError,
      };
    }
  }

  if (config.provider === 'resend') {
    try {
      const client = getResendClient();
      if (!client) {
        return {
          success: false,
          id: null,
          code: 'RESEND_CLIENT_UNAVAILABLE',
          error: 'Resend client is not available.',
        };
      }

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
        const cleanError = redactSecrets(error.message || 'Resend API rejected the email request.');
        return {
          success: false,
          id: null,
          code: sanitizeErrorCode(error.name || 'RESEND_API_ERROR'),
          error: cleanError,
        };
      }

      return {
        success: true,
        id: data?.id || null,
        code: null,
        error: null,
      };
    } catch (err) {
      const cleanError = redactSecrets(err?.message ? String(err.message) : 'Unexpected Resend API error.');
      return {
        success: false,
        id: null,
        code: sanitizeErrorCode(err?.name || err?.code || 'RESEND_SEND_EXCEPTION'),
        error: cleanError,
      };
    }
  }

  if (config.provider === 'apps_script') {
    return await sendViaAppsScript({
      to: recipients,
      subject: resolvedSubject,
      html,
      text,
      from: resolvedFrom,
      replyTo,
      attachments,
      idempotencyKey,
    });
  }

  return {
    success: false,
    id: null,
    code: 'UNSUPPORTED_PROVIDER',
    error: `Unsupported email provider: '${config.provider}'. Supported providers are 'apps_script', 'gmail', and 'resend'.`,
  };
}

/**
 * Sends transactional email via Google Apps Script web app relay.
 * Follows HTTP 302 redirects, parses JSON response, and respects 15s timeout.
 */
export async function sendViaAppsScript({
  to,
  subject,
  html,
  text,
  from = env.emailFrom || (env.emailUser ? `BIOVAULT <${env.emailUser}>` : ''),
  replyTo = env.emailReplyTo || undefined,
  attachments,
  idempotencyKey,
} = {}) {
  const normalizedTo = Array.isArray(to) ? (to.length === 1 ? to[0] : to.join(', ')) : String(to || '').trim();

  if (mockAppsScriptDispatcher) {
    try {
      const mockResult = await mockAppsScriptDispatcher({
        to: normalizedTo,
        subject,
        html,
        text,
        from,
        replyTo,
        attachments,
        ...(idempotencyKey ? { idempotencyKey } : {}),
      });
      return mockResult;
    } catch (err) {
      return {
        success: false,
        id: null,
        code: sanitizeErrorCode(err?.code || 'APPS_SCRIPT_MOCK_ERROR'),
        error: redactSecrets(err?.message || 'Apps Script mock error'),
      };
    }
  }

  if (!env.appsScriptUrl) {
    return {
      success: false,
      id: null,
      code: 'APPS_SCRIPT_URL_UNAVAILABLE',
      error: 'Google Apps Script URL is not configured.',
    };
  }

  const payload = {
    token: env.appsScriptApiToken,
    to: normalizedTo,
    subject,
    from,
    ...(idempotencyKey ? { idempotencyKey } : {}),
    ...(replyTo ? { replyTo } : {}),
    ...(html ? { html } : {}),
    ...(text ? { text } : {}),
    ...(Array.isArray(attachments) && attachments.length > 0 ? { attachments } : {}),
  };

  try {
    const response = await fetch(env.appsScriptUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
      redirect: 'follow',
      signal: AbortSignal.timeout(15000),
    });

    const responseText = await response.text();
    let data;
    try {
      data = JSON.parse(responseText);
    } catch {
      return {
        success: false,
        id: null,
        code: 'MALFORMED_PROVIDER_RESPONSE',
        error: 'Google Apps Script returned an invalid non-JSON response.',
      };
    }

    if (!response.ok) {
      const cleanError = redactSecrets(data?.error || response.statusText || 'Google Apps Script HTTP request failed.');
      return {
        success: false,
        id: null,
        code: sanitizeErrorCode(data?.code || `HTTP_${response.status}`),
        error: cleanError,
      };
    }

    if (data?.success === true) {
      return {
        success: true,
        id: data?.id || data?.messageId || 'apps-script-ok',
        deduplicated: Boolean(data?.deduplicated),
        code: null,
        error: null,
      };
    }

    const cleanError = redactSecrets(data?.error || 'Google Apps Script failed to send email.');
    return {
      success: false,
      id: null,
      code: sanitizeErrorCode(data?.code || 'APPS_SCRIPT_ERROR'),
      error: cleanError,
    };
  } catch (err) {
    if (err?.name === 'AbortError' || err?.name === 'TimeoutError') {
      return {
        success: false,
        id: null,
        code: 'APPS_SCRIPT_TIMEOUT',
        error: 'Google Apps Script request timed out after 15 seconds.',
      };
    }

    const cleanError = redactSecrets(err?.message ? String(err.message) : 'Apps Script dispatch exception.');
    return {
      success: false,
      id: null,
      code: sanitizeErrorCode(err?.code || err?.name || 'APPS_SCRIPT_SEND_EXCEPTION'),
      error: cleanError,
    };
  }
}

/**
 * Dispatches customer confirmation and BIOVAULT internal notification independently
 * after booking persistence. Never throws and never exposes secrets.
 */
export async function dispatchBookingNotifications(booking, { sender = sendEmail } = {}) {
  const config = validateEmailConfig();
  const hasCustomerConsent = Boolean(booking?.emailConsent);

  const defaultFrom = env.emailFrom || (env.emailUser ? `BIOVAULT <${env.emailUser}>` : '');
  const defaultReplyTo = env.emailReplyTo || 'biovault26@gmail.com';
  const adminRecipient = env.bookingNotificationEmail || 'biovault26@gmail.com';

  const outcome = {
    emailNotificationStatus: hasCustomerConsent
      ? config.configured
        ? 'pending'
        : 'not_configured'
      : 'skipped',
    internalNotificationStatus:
      config.configured && adminRecipient ? 'pending' : 'not_configured',
    customerEmailSentAt: null,
    adminEmailSentAt: null,
    customerEmailErrorCode: '',
    adminEmailErrorCode: '',
  };

  if (!config.configured) {
    return outcome;
  }

  const tasks = [];

  // Customer confirmation email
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
            from: defaultFrom,
            replyTo: defaultReplyTo,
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

  // Admin notification email
  if (adminRecipient) {
    tasks.push(
      (async () => {
        try {
          const { subject, html, text } = buildAdminBookingNotificationEmail(booking);
          const result = await sender({
            to: adminRecipient,
            subject,
            html,
            text,
            from: defaultFrom,
            replyTo: defaultReplyTo,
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
