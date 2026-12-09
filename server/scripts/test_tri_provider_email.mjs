import assert from 'node:assert/strict';
import {
  resolveActiveProvider,
  validateEmailConfig,
  sendEmail,
  sendViaAppsScript,
  dispatchBookingNotifications,
  setMockNodemailerTransporter,
  setMockResendClient,
  setMockAppsScriptDispatcher,
  redactSecrets,
  sanitizeErrorCode,
} from '../src/services/email/emailService.js';
import { buildCustomerBookingConfirmationEmail } from '../src/services/email/templates/customerBookingConfirmation.js';
import { buildAdminBookingNotificationEmail } from '../src/services/email/templates/adminBookingNotification.js';
import { buildContactEnquiryNotificationEmail } from '../src/services/email/templates/contactEnquiryNotification.js';
import { env } from '../src/config/env.js';

let passed = 0;
let failed = 0;

function runTest(name, fn) {
  try {
    fn();
    console.log(`  PASS: ${name}`);
    passed++;
  } catch (err) {
    console.error(`  FAIL: ${name}`);
    console.error(`    ${err.message}`);
    failed++;
  }
}

async function runAsyncTest(name, fn) {
  try {
    await fn();
    console.log(`  PASS: ${name}`);
    passed++;
  } catch (err) {
    console.error(`  FAIL: ${name}`);
    console.error(`    ${err.message}`);
    failed++;
  }
}

const sampleBooking = {
  bookingId: 'BV-20261130-TEST1',
  customerName: 'Ankitha M',
  email: 'customer@example.com',
  phone: '9876543210',
  scheduledDate: '2026-12-05',
  scheduledTime: '10:00 AM',
  status: 'confirmed',
  totalPrice: 1250,
  emailConsent: true,
  services: [
    { serviceNameSnapshot: 'Complete Blood Count (CBC)', quantity: 1, unitPriceSnapshot: 450, lineTotal: 450 },
    { serviceNameSnapshot: 'Lipid Profile', quantity: 1, unitPriceSnapshot: 800, lineTotal: 800 },
  ],
};

const sampleEnquiry = {
  enquiryReference: 'ENQ-20261130-TEST1',
  fullName: 'Dr. Jane Doe',
  email: 'doctor@example.com',
  phone: '9876543210',
  institution: 'Apollo Hospital',
  subject: 'Corporate Health Checkup Inquiry',
  message: 'We are interested in organizing an on-site health screening camp for 200 employees.',
};

console.log('--- Starting BIOVAULT Tri-Provider Email Test Suite (100% Mocked) ---\n');

// 1. Provider resolution tests
console.log('[Suite 1] Provider Resolution & Configuration Validation');

runTest('Resolves apps_script and aliases gas, google_apps_script', () => {
  assert.equal(resolveActiveProvider('apps_script'), 'apps_script');
  assert.equal(resolveActiveProvider('gas'), 'apps_script');
  assert.equal(resolveActiveProvider('google_apps_script'), 'apps_script');
  assert.equal(resolveActiveProvider('APPS_SCRIPT'), 'apps_script');
});

runTest('Resolves gmail and smtp', () => {
  assert.equal(resolveActiveProvider('gmail'), 'gmail');
  assert.equal(resolveActiveProvider('smtp'), 'gmail');
  assert.equal(resolveActiveProvider('GMAIL'), 'gmail');
});

runTest('Resolves resend', () => {
  assert.equal(resolveActiveProvider('resend'), 'resend');
  assert.equal(resolveActiveProvider('RESEND'), 'resend');
});

runTest('Validates unsupported provider properly', () => {
  const result = validateEmailConfig('unknown_provider');
  assert.equal(result.configured, false);
  assert.equal(result.provider, 'unknown_provider');
  assert.ok(result.missing.includes('INVALID_PROVIDER'));
});

runTest('Validates missing configuration for apps_script when not mocked', () => {
  const res = validateEmailConfig('apps_script');
  if (!env.appsScriptUrl || !env.appsScriptApiToken) {
    assert.equal(res.configured, false);
    assert.ok(res.missing.includes('APPS_SCRIPT_URL') || res.missing.includes('APPS_SCRIPT_API_TOKEN'));
  }
});

// 2. Secret Redaction Tests
console.log('\n[Suite 2] Secret Redaction & Sanitization');

runTest('Redacts sensitive tokens from error strings', () => {
  const testSecret = env.appsScriptApiToken || 'super_secret_gas_token_12345';
  const rawMsg = `Error connecting with token ${testSecret} to Apps Script`;
  const sanitized = redactSecrets(rawMsg);
  if (env.appsScriptApiToken) {
    assert.ok(!sanitized.includes(testSecret));
    assert.ok(sanitized.includes('[REDACTED]'));
  } else {
    assert.ok(typeof sanitized === 'string');
  }
});

runTest('Sanitizes error codes safely', () => {
  assert.equal(sanitizeErrorCode('INVALID_TOKEN$#@!'), 'INVALID_TOKEN');
  assert.equal(sanitizeErrorCode('ESOCKET:SELF-SIGNED'), 'ESOCKETSELF-SIGNED');
  assert.equal(sanitizeErrorCode(null), '');
});

// 3. Template Verification & Content Preservation
console.log('\n[Suite 3] Template Rendering & Full HTML/Text Preservation');

runTest('Customer booking confirmation template renders required fields, tables, and formatting', () => {
  const rendered = buildCustomerBookingConfirmationEmail(sampleBooking);
  assert.ok(rendered.subject.includes(sampleBooking.bookingId));
  assert.ok(rendered.html.includes(sampleBooking.bookingId));
  assert.ok(rendered.html.includes('Complete Blood Count (CBC)'));
  assert.ok(rendered.html.includes('Lipid Profile'));
  assert.ok(rendered.html.includes('₹1,250.00'));
  assert.ok(rendered.text.includes(sampleBooking.bookingId));
  assert.ok(rendered.text.includes('Complete Blood Count (CBC)'));
  assert.ok(rendered.text.includes('Lipid Profile'));
});

runTest('Admin booking notification template renders customer details, pricing, and services', () => {
  const rendered = buildAdminBookingNotificationEmail(sampleBooking);
  assert.ok(rendered.subject.includes(sampleBooking.bookingId));
  assert.ok(rendered.html.includes(sampleBooking.customerName));
  assert.ok(rendered.html.includes('Complete Blood Count (CBC)'));
  assert.ok(rendered.text.includes(sampleBooking.customerName));
});

runTest('Contact enquiry notification template renders institution, subject, and message', () => {
  const rendered = buildContactEnquiryNotificationEmail(sampleEnquiry);
  assert.ok(rendered.subject.includes(sampleEnquiry.enquiryReference));
  assert.ok(rendered.html.includes(sampleEnquiry.fullName));
  assert.ok(rendered.html.includes(sampleEnquiry.institution));
  assert.ok(rendered.text.includes(sampleEnquiry.enquiryReference));
});

// 4. Google Apps Script Generic Payload Contract Tests
console.log('\n[Suite 4] Google Apps Script Generic Payload Contract & Dispatch');

await runAsyncTest('Verifies generic payload structure (token, to, subject, html, text, replyTo)', async () => {
  let capturedPayload = null;
  setMockAppsScriptDispatcher(async (payload) => {
    capturedPayload = payload;
    return {
      success: true,
      id: 'gas-contract-ok',
      code: null,
      error: null,
    };
  });

  const { subject, html, text } = buildCustomerBookingConfirmationEmail(sampleBooking);
  const res = await sendEmail({
    to: sampleBooking.email,
    subject,
    html,
    text,
    from: 'BIOVAULT <bio26vault@gmail.com>',
    replyTo: 'biovault26@gmail.com',
    provider: 'apps_script',
  });

  assert.equal(res.success, true);
  assert.equal(res.id, 'gas-contract-ok');

  // Verify generic contract fields
  assert.ok(capturedPayload, 'Payload must be passed to dispatcher');
  assert.equal(capturedPayload.to, 'customer@example.com');
  assert.ok(capturedPayload.subject.includes('BV-20261130-TEST1'));
  assert.equal(capturedPayload.replyTo, 'biovault26@gmail.com');
  assert.ok(capturedPayload.html.includes('Complete Blood Count (CBC)'));
  assert.ok(capturedPayload.text.includes('Complete Blood Count (CBC)'));
  assert.equal(capturedPayload.from, 'BIOVAULT <bio26vault@gmail.com>');

  // Verify legacy/booking-specific fields are NOT sent in the generic contract
  assert.equal(capturedPayload.type, undefined);
  assert.equal(capturedPayload.customerEmail, undefined);
  assert.equal(capturedPayload.customerName, undefined);
  assert.equal(capturedPayload.customerConsent, undefined);
  assert.equal(capturedPayload.details, undefined);

  setMockAppsScriptDispatcher(null);
});

await runAsyncTest('Authentication failure (invalid token) returns UNAUTHORIZED', async () => {
  setMockAppsScriptDispatcher(async () => {
    return {
      success: false,
      id: null,
      code: 'UNAUTHORIZED',
      error: 'Unauthorized: Invalid or missing API token.',
    };
  });

  const res = await sendEmail({
    to: 'customer@example.com',
    subject: 'Test Subject',
    html: '<p>Test</p>',
    provider: 'apps_script',
  });

  assert.equal(res.success, false);
  assert.equal(res.id, null);
  assert.equal(res.code, 'UNAUTHORIZED');
  assert.ok(res.error.includes('Unauthorized'));

  setMockAppsScriptDispatcher(null);
});

await runAsyncTest('Invalid recipient address returns INVALID_RECIPIENT', async () => {
  setMockAppsScriptDispatcher(async () => {
    return {
      success: false,
      id: null,
      code: 'INVALID_RECIPIENT',
      error: 'A valid recipient email address is required.',
    };
  });

  const res = await sendEmail({
    to: 'bad-email-address',
    subject: 'Test Subject',
    html: '<p>Test</p>',
    provider: 'apps_script',
  });

  assert.equal(res.success, false);
  assert.equal(res.code, 'INVALID_RECIPIENT');

  setMockAppsScriptDispatcher(null);
});

await runAsyncTest('Apps Script quota exceeded returns QUOTA_EXCEEDED', async () => {
  setMockAppsScriptDispatcher(async () => {
    return {
      success: false,
      id: null,
      code: 'QUOTA_EXCEEDED',
      error: 'Service invoked too many times for one day: email limit reached.',
    };
  });

  const res = await sendEmail({
    to: 'customer@example.com',
    subject: 'Test Subject',
    html: '<p>Test</p>',
    provider: 'apps_script',
  });

  assert.equal(res.success, false);
  assert.equal(res.code, 'QUOTA_EXCEEDED');
  assert.ok(res.error.includes('email limit reached'));

  setMockAppsScriptDispatcher(null);
});

await runAsyncTest('Apps Script timeout returns APPS_SCRIPT_TIMEOUT', async () => {
  setMockAppsScriptDispatcher(async () => {
    const err = new Error('The operation was aborted');
    err.name = 'TimeoutError';
    err.code = 'APPS_SCRIPT_TIMEOUT';
    throw err;
  });

  const res = await sendEmail({
    to: 'customer@example.com',
    subject: 'Test Timeout',
    html: '<p>Test</p>',
    provider: 'apps_script',
  });

  assert.equal(res.success, false);
  assert.equal(res.code, 'APPS_SCRIPT_TIMEOUT');

  setMockAppsScriptDispatcher(null);
});

await runAsyncTest('Apps Script unconfigured URL returns APPS_SCRIPT_URL_UNAVAILABLE without mock', async () => {
  if (!env.appsScriptUrl) {
    const res = await sendViaAppsScript({
      to: 'customer@example.com',
      subject: 'Test',
      html: '<p>Test</p>',
    });
    assert.equal(res.success, false);
    assert.equal(res.code, 'APPS_SCRIPT_URL_UNAVAILABLE');
  }
});

// 5. Booking Notification Orchestration (Customer + Admin Independent Outcomes)
console.log('\n[Suite 5] dispatchBookingNotifications Integration with Apps Script');

await runAsyncTest('Both customer and admin notifications succeed independently', async () => {
  setMockNodemailerTransporter({ sendMail: async () => ({ messageId: '<test>' }) });

  const sentMessages = [];
  const mockSender = async (opts) => {
    sentMessages.push(opts);
    return { success: true, id: `msg-${sentMessages.length}`, code: null, error: null };
  };

  const outcome = await dispatchBookingNotifications(sampleBooking, { sender: mockSender });

  assert.equal(outcome.emailNotificationStatus, 'sent');
  assert.equal(outcome.internalNotificationStatus, 'sent');
  assert.ok(outcome.customerEmailSentAt instanceof Date);
  assert.ok(outcome.adminEmailSentAt instanceof Date);
  assert.equal(outcome.customerEmailErrorCode, '');
  assert.equal(outcome.adminEmailErrorCode, '');
  assert.equal(sentMessages.length, 2);
  assert.equal(sentMessages[0].to, sampleBooking.email);
  assert.equal(sentMessages[1].to, 'biovault26@gmail.com');

  setMockNodemailerTransporter(null);
});

await runAsyncTest('Customer consent disabled: customer skipped, admin still sent', async () => {
  setMockNodemailerTransporter({ sendMail: async () => ({ messageId: '<test>' }) });

  const sentMessages = [];
  const mockSender = async (opts) => {
    sentMessages.push(opts);
    return { success: true, id: `msg-${sentMessages.length}`, code: null, error: null };
  };

  const noConsentBooking = { ...sampleBooking, emailConsent: false };
  const outcome = await dispatchBookingNotifications(noConsentBooking, { sender: mockSender });

  assert.equal(outcome.emailNotificationStatus, 'skipped');
  assert.equal(outcome.internalNotificationStatus, 'sent');
  assert.equal(outcome.customerEmailSentAt, null);
  assert.ok(outcome.adminEmailSentAt instanceof Date);
  assert.equal(sentMessages.length, 1);
  assert.equal(sentMessages[0].to, 'biovault26@gmail.com');

  setMockNodemailerTransporter(null);
});

await runAsyncTest('Customer delivery fails (quota exceeded), admin delivery succeeds independently', async () => {
  setMockNodemailerTransporter({ sendMail: async () => ({ messageId: '<test>' }) });

  const mockSender = async (opts) => {
    if (opts.to === sampleBooking.email) {
      return { success: false, id: null, code: 'QUOTA_EXCEEDED', error: 'Daily recipient quota exceeded' };
    }
    return { success: true, id: 'admin-msg-ok', code: null, error: null };
  };

  const outcome = await dispatchBookingNotifications(sampleBooking, { sender: mockSender });

  assert.equal(outcome.emailNotificationStatus, 'failed');
  assert.equal(outcome.internalNotificationStatus, 'sent');
  assert.equal(outcome.customerEmailErrorCode, 'QUOTA_EXCEEDED');
  assert.equal(outcome.customerEmailSentAt, null);
  assert.ok(outcome.adminEmailSentAt instanceof Date);
  assert.equal(outcome.adminEmailErrorCode, '');

  setMockNodemailerTransporter(null);
});

await runAsyncTest('Admin delivery fails (timeout), customer delivery succeeds independently', async () => {
  setMockNodemailerTransporter({ sendMail: async () => ({ messageId: '<test>' }) });

  const mockSender = async (opts) => {
    if (opts.to === 'biovault26@gmail.com') {
      return { success: false, id: null, code: 'APPS_SCRIPT_TIMEOUT', error: 'Admin dispatch timeout' };
    }
    return { success: true, id: 'cust-msg-ok', code: null, error: null };
  };

  const outcome = await dispatchBookingNotifications(sampleBooking, { sender: mockSender });

  assert.equal(outcome.emailNotificationStatus, 'sent');
  assert.equal(outcome.internalNotificationStatus, 'failed');
  assert.equal(outcome.adminEmailErrorCode, 'APPS_SCRIPT_TIMEOUT');
  assert.ok(outcome.customerEmailSentAt instanceof Date);
  assert.equal(outcome.adminEmailSentAt, null);

  setMockNodemailerTransporter(null);
});

// 6. Contact Enquiry Notification via Apps Script
console.log('\n[Suite 6] Contact Enquiry Notification via Apps Script');

await runAsyncTest('Contact enquiry notification dispatches via Apps Script mock', async () => {
  let capturedPayload = null;
  setMockAppsScriptDispatcher(async (payload) => {
    capturedPayload = payload;
    return { success: true, id: 'gas-enq-999', code: null, error: null };
  });

  const { subject, html, text } = buildContactEnquiryNotificationEmail(sampleEnquiry);
  const res = await sendEmail({
    to: 'biovault26@gmail.com',
    subject,
    html,
    text,
    from: 'BIOVAULT <bio26vault@gmail.com>',
    replyTo: sampleEnquiry.email,
    provider: 'apps_script',
  });

  assert.equal(res.success, true);
  assert.equal(res.id, 'gas-enq-999');
  assert.equal(capturedPayload.to, 'biovault26@gmail.com');
  assert.equal(capturedPayload.replyTo, sampleEnquiry.email);
  assert.ok(capturedPayload.subject.includes(sampleEnquiry.enquiryReference));

  setMockAppsScriptDispatcher(null);
});

// 7. Gmail SMTP and Resend Provider Mock Regressions
console.log('\n[Suite 7] Gmail SMTP and Resend Provider Mock Regressions');

await runAsyncTest('Gmail SMTP mock functions without regression', async () => {
  setMockNodemailerTransporter({
    sendMail: async (mailOptions) => {
      assert.equal(mailOptions.to, 'customer@example.com');
      return { messageId: '<smtp-test-id@gmail.com>' };
    },
  });

  const res = await sendEmail({
    to: 'customer@example.com',
    subject: 'Gmail SMTP Test',
    html: '<p>Gmail Test</p>',
    provider: 'gmail',
  });

  assert.equal(res.success, true);
  assert.equal(res.id, '<smtp-test-id@gmail.com>');
  assert.equal(res.code, null);

  setMockNodemailerTransporter(null);
});

await runAsyncTest('Resend SDK mock functions without regression', async () => {
  setMockResendClient({
    emails: {
      send: async (payload) => {
        assert.equal(payload.to, 'customer@example.com');
        return { data: { id: 'resend-test-id' }, error: null };
      },
    },
  });

  const res = await sendEmail({
    to: 'customer@example.com',
    subject: 'Resend Test',
    html: '<p>Resend Test</p>',
    provider: 'resend',
  });

  assert.equal(res.success, true);
  assert.equal(res.id, 'resend-test-id');
  assert.equal(res.code, null);

  setMockResendClient(null);
});

// Summary
console.log(`\n==================================================`);
console.log(`Total tests run: ${passed + failed}`);
console.log(`Passed: ${passed}`);
console.log(`Failed: ${failed}`);
console.log(`==================================================\n`);

if (failed > 0) {
  process.exit(1);
}
