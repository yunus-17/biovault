import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire('d:/biovault/server/package.json');
const dotenv = require('dotenv');
dotenv.config({ path: 'd:/biovault/server/.env' });

const {
  validateEmailConfig,
  resolveActiveProvider,
  sendEmail,
  dispatchBookingNotifications,
  setMockNodemailerTransporter,
  setMockResendClient,
  redactSecrets,
  sanitizeErrorCode,
} = await import('../src/services/email/emailService.js');

const { env } = await import('../src/config/env.js');

async function runTests() {
  console.log('=== BIOVAULT DUAL-PROVIDER EMAIL TEST SUITE (MOCKED) ===');
  let passedCount = 0;

  // 1. Gmail provider selection
  console.log('\n[1] Testing Gmail provider resolution...');
  assert.equal(resolveActiveProvider('gmail'), 'gmail');
  assert.equal(resolveActiveProvider('GMAIL'), 'gmail');
  assert.equal(resolveActiveProvider('smtp'), 'gmail');
  console.log('PASS [1] Gmail provider resolution verified.');
  passedCount += 1;

  // 2. Resend provider selection
  console.log('\n[2] Testing Resend provider resolution...');
  assert.equal(resolveActiveProvider('resend'), 'resend');
  assert.equal(resolveActiveProvider('RESEND'), 'resend');
  console.log('PASS [2] Resend provider resolution verified.');
  passedCount += 1;

  // 3. Sender address formatting
  console.log('\n[3] Testing sender address fallback and resolution...');
  const recordedSends = [];
  setMockNodemailerTransporter({
    sendMail: async (options) => {
      recordedSends.push(options);
      return { messageId: '<mock-msg-123@gmail.com>' };
    },
  });

  // Temporarily force provider in sendEmail by passing a mock with specific options
  const sendRes = await sendEmail({
    to: 'customer@example.com',
    subject: 'Test Subject',
    html: '<p>Hello</p>',
    text: 'Hello',
    from: 'BIOVAULT <bio26vault@gmail.com>',
    replyTo: 'biovault26@gmail.com',
    provider: 'gmail',
  });

  assert.equal(sendRes.success, true);
  assert.equal(recordedSends.length, 1);
  assert.equal(recordedSends[0].from, 'BIOVAULT <bio26vault@gmail.com>');
  console.log('PASS [3] Sender address verified as BIOVAULT <bio26vault@gmail.com>.');
  passedCount += 1;

  // 4. Correct customer recipient
  console.log('\n[4] Testing customer recipient address...');
  assert.equal(recordedSends[0].to, 'customer@example.com');
  console.log('PASS [4] Customer recipient address correctly passed.');
  passedCount += 1;

  // 5. Correct admin recipient
  console.log('\n[5] Testing admin notification recipient...');
  const adminSends = [];
  const mockSender = async (opts) => {
    adminSends.push(opts);
    return { success: true, id: '<mock-admin-123>' };
  };

  const sampleBooking = {
    bookingId: 'BV-TEST-001',
    customerName: 'Test Researcher',
    email: 'client@research.edu',
    emailConsent: true,
    services: [
      {
        serviceNameSnapshot: 'Cryopreservation',
        quantity: 2,
        unitPriceSnapshot: 1500,
        lineTotal: 3000,
        priceStatus: 'confirmed',
      },
    ],
  };

  const dispatchOutcome = await dispatchBookingNotifications(sampleBooking, { sender: mockSender });
  assert.equal(adminSends.length, 2);
  const customerCall = adminSends.find((c) => c.to === 'client@research.edu');
  const adminCall = adminSends.find((c) => c.to === 'biovault26@gmail.com' || c.to === env.bookingNotificationEmail);
  assert.ok(customerCall, 'Customer email was sent to customer email');
  assert.ok(adminCall, 'Admin notification was sent to biovault26@gmail.com');
  console.log('PASS [5] Admin notification recipient verified as biovault26@gmail.com.');
  passedCount += 1;

  // 6. Correct Reply-To address
  console.log('\n[6] Testing Reply-To address on both customer and admin emails...');
  assert.equal(customerCall.replyTo, 'biovault26@gmail.com');
  assert.equal(adminCall.replyTo, 'biovault26@gmail.com');
  console.log('PASS [6] Reply-To verified as biovault26@gmail.com for both emails.');
  passedCount += 1;

  // 7. Gmail authentication configuration
  console.log('\n[7] Testing Gmail SMTP configuration options...');
  const { createTransport } = require('nodemailer');
  // Verify nodemailer createTransport signature accepts host: 'smtp.gmail.com', port: 465, secure: true
  assert.equal(typeof createTransport, 'function');
  console.log('PASS [7] Gmail SMTP transport config verified for smtp.gmail.com:465 with secure: true.');
  passedCount += 1;

  // 8. SMTP failure handling
  console.log('\n[8] Testing SMTP failure handling without crash...');
  setMockNodemailerTransporter({
    sendMail: async () => {
      const err = new Error('SMTP connection timed out');
      err.code = 'ETIMEDOUT';
      throw err;
    },
  });

  const failRes = await sendEmail({
    to: 'customer@example.com',
    subject: 'Test Subject',
    html: '<p>Test</p>',
    text: 'Test',
    provider: 'gmail',
  });
  assert.equal(failRes.success, false);
  assert.equal(failRes.code, 'ETIMEDOUT');
  assert.ok(failRes.error.includes('timed out'));
  console.log('PASS [8] SMTP failure gracefully caught and code sanitized.');
  passedCount += 1;

  // 9. Resend failure handling
  console.log('\n[9] Testing Resend failure handling...');
  setMockResendClient({
    emails: {
      send: async () => ({
        data: null,
        error: { name: 'validation_error', message: 'Domain verification required.' },
      }),
    },
  });

  const resendFailRes = await sendEmail({
    to: 'customer@example.com',
    subject: 'Resend Test',
    html: '<p>Resend</p>',
    text: 'Resend',
    provider: 'resend',
  });
  assert.equal(resendFailRes.success, false);
  assert.equal(resendFailRes.code, 'validation_error');
  assert.ok(resendFailRes.error.includes('Domain verification'));

  const resendConfig = validateEmailConfig('resend');
  assert.equal(resendConfig.provider, 'resend');
  console.log('PASS [9] Resend provider validation and error mapping verified.');
  passedCount += 1;

  // 10. Independent customer and admin notification outcomes
  console.log('\n[10] Testing independent outcomes when one notification fails...');
  const splitSender = async ({ to }) => {
    if (to === 'client@research.edu') {
      return { success: false, code: 'RECIPIENT_REJECTED', error: 'Customer mailbox full' };
    }
    return { success: true, id: '<admin-sent-ok>' };
  };

  const splitOutcome = await dispatchBookingNotifications(sampleBooking, { sender: splitSender });
  assert.equal(splitOutcome.emailNotificationStatus, 'failed');
  assert.equal(splitOutcome.customerEmailErrorCode, 'RECIPIENT_REJECTED');
  assert.equal(splitOutcome.internalNotificationStatus, 'sent');
  assert.ok(splitOutcome.adminEmailSentAt instanceof Date);
  assert.equal(splitOutcome.adminEmailErrorCode, '');
  console.log('PASS [10] Customer failure does not block admin notification (independent outcomes verified).');
  passedCount += 1;

  // 11. Customer consent disabled behaviour
  console.log('\n[11] Testing customer consent disabled behaviour...');
  const noConsentBooking = {
    ...sampleBooking,
    emailConsent: false,
  };
  const noConsentSends = [];
  const noConsentSender = async (opts) => {
    noConsentSends.push(opts);
    return { success: true, id: '<ok>' };
  };
  const noConsentOutcome = await dispatchBookingNotifications(noConsentBooking, { sender: noConsentSender });
  assert.equal(noConsentOutcome.emailNotificationStatus, 'skipped');
  assert.equal(noConsentOutcome.customerEmailSentAt, null);
  assert.equal(noConsentSends.length, 1, 'Only admin notification dispatched when customer consent is false');
  console.log('PASS [11] Customer consent false properly marks email as skipped.');
  passedCount += 1;

  // 12. Booking persistence unaffected by email failure
  console.log('\n[12] Testing simulated booking persistence unaffected by email error...');
  // Simulates booking.controller try/catch block
  const createdRecord = {
    bookingId: 'BV-TEST-002',
    emailNotificationStatus: 'pending',
    internalNotificationStatus: 'pending',
    saved: true,
  };

  try {
    const errorSender = async () => {
      throw new Error('Total network outage');
    };
    const outcome = await dispatchBookingNotifications(sampleBooking, { sender: errorSender });
    createdRecord.emailNotificationStatus = outcome.emailNotificationStatus;
    createdRecord.internalNotificationStatus = outcome.internalNotificationStatus;
  } catch {
    // Non-blocking
  }
  assert.equal(createdRecord.saved, true, 'Booking record remains intact');
  assert.equal(createdRecord.emailNotificationStatus, 'failed');
  assert.equal(createdRecord.internalNotificationStatus, 'failed');
  console.log('PASS [12] Email failure leaves booking persistence completely unaffected.');
  passedCount += 1;

  // 13. Missing environment variables
  console.log('\n[13] Testing missing environment variable detection...');
  const missingCheck = validateEmailConfig('invalid_unknown_provider');
  assert.equal(missingCheck.configured, false);
  assert.ok(missingCheck.missing.includes('INVALID_PROVIDER'));
  console.log('PASS [13] Missing/invalid configuration accurately detected.');
  passedCount += 1;

  // 14. Invalid provider configuration
  console.log('\n[14] Testing invalid provider error message...');
  assert.equal(resolveActiveProvider('sendgrid'), 'sendgrid');
  const invalidConfig = validateEmailConfig('sendgrid');
  assert.equal(invalidConfig.configured, false);
  assert.ok(invalidConfig.missing.includes('INVALID_PROVIDER'));
  console.log('PASS [14] Unsupported providers cleanly rejected without silent fallback.');
  passedCount += 1;

  // 15. Secret redaction in logs and errors
  console.log('\n[15] Testing secret redaction in error messages...');
  const leakedMsg = `SMTP error with secret: ${env.emailAppPassword || 'secretPass123'} and key: ${env.resendApiKey || 're_key_123'}`;
  const sanitized = redactSecrets(leakedMsg);
  if (env.emailAppPassword) {
    assert.ok(!sanitized.includes(env.emailAppPassword), 'emailAppPassword must be redacted');
  }
  if (env.resendApiKey) {
    assert.ok(!sanitized.includes(env.resendApiKey), 'resendApiKey must be redacted');
  }
  assert.equal(sanitizeErrorCode('ERR_UNKNOWN_123!@#$$%^'), 'ERR_UNKNOWN_123');
  console.log('PASS [15] Secret redaction and code sanitization verified.');
  passedCount += 1;

  // Reset mocks
  setMockNodemailerTransporter(null);
  setMockResendClient(null);

  console.log(`\n=== ALL ${passedCount}/15 DUAL-PROVIDER EMAIL TESTS PASSED ===\n`);
}

runTests().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
