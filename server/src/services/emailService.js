import { Resend } from 'resend';
import { env } from '../config/env.js';

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatPreferredDate(dateValue) {
  if (!dateValue) return 'Not specified';
  try {
    return new Date(dateValue).toISOString().slice(0, 10);
  } catch {
    return 'Not specified';
  }
}

function buildCustomerEmailContent(booking, receiptUrl) {
  const dateText = formatPreferredDate(booking.preferredDate);
  const locationText = booking.location?.trim() || 'Not specified';
  const safeReceiptUrl = receiptUrl ? escapeHtml(receiptUrl) : '';

  const html = `
    <div style="font-family: Arial, sans-serif; color: #24212B; max-width: 600px; margin: 0 auto; border: 1px solid #AE9ABB; border-radius: 12px; overflow: hidden;">
      <div style="background-color: #513758; color: #F5F2F8; padding: 24px 28px;">
        <p style="margin: 0 0 6px; font-size: 11px; letter-spacing: 2px; text-transform: uppercase; color: #AE9ABB;">BIOVAULT</p>
        <h1 style="margin: 0; font-size: 22px; font-weight: 600;">Service Booking Enquiry Received</h1>
      </div>
      <div style="padding: 24px 28px; background-color: #FFFFFF;">
        <p style="margin: 0 0 16px; line-height: 1.55;">
          Dear ${escapeHtml(booking.customerName)},
        </p>
        <p style="margin: 0 0 18px; line-height: 1.55;">
          Thank you for submitting a service booking enquiry with BIOVAULT. Your request has been logged and is currently <strong>Pending Review</strong>.
        </p>
        <table style="width: 100%; border-collapse: collapse; margin-bottom: 18px; font-size: 14px;">
          <tr><td style="padding: 8px 0; border-bottom: 1px solid #EEE; color: #513758;"><strong>Booking Reference</strong></td><td style="padding: 8px 0; border-bottom: 1px solid #EEE;">${escapeHtml(booking.bookingId)}</td></tr>
          <tr><td style="padding: 8px 0; border-bottom: 1px solid #EEE; color: #513758;"><strong>Service</strong></td><td style="padding: 8px 0; border-bottom: 1px solid #EEE;">${escapeHtml(booking.serviceNameSnapshot)}</td></tr>
          <tr><td style="padding: 8px 0; border-bottom: 1px solid #EEE; color: #513758;"><strong>Quantity</strong></td><td style="padding: 8px 0; border-bottom: 1px solid #EEE;">${escapeHtml(booking.quantity)}</td></tr>
          <tr><td style="padding: 8px 0; border-bottom: 1px solid #EEE; color: #513758;"><strong>Sample Type</strong></td><td style="padding: 8px 0; border-bottom: 1px solid #EEE;">${escapeHtml(booking.sampleType)}</td></tr>
          <tr><td style="padding: 8px 0; border-bottom: 1px solid #EEE; color: #513758;"><strong>Preferred Date</strong></td><td style="padding: 8px 0; border-bottom: 1px solid #EEE;">${escapeHtml(dateText)}</td></tr>
          <tr><td style="padding: 8px 0; border-bottom: 1px solid #EEE; color: #513758;"><strong>Location</strong></td><td style="padding: 8px 0; border-bottom: 1px solid #EEE;">${escapeHtml(locationText)}</td></tr>
        </table>
        ${
          safeReceiptUrl
            ? `<p style="margin: 0 0 18px;"><a href="${safeReceiptUrl}" style="display: inline-block; background-color: #768340; color: #FFFFFF; text-decoration: none; padding: 10px 18px; border-radius: 999px; font-size: 13px; font-weight: bold;">View Your Booking Receipt</a></p>`
            : ''
        }
        <p style="margin: 0; font-size: 12px; color: #555; line-height: 1.5;">
          Please note: submitting an enquiry does not confirm service availability, pricing, or preferred dates. Our team will review your request and follow up directly.
        </p>
      </div>
    </div>
  `;

  const text = [
    'BIOVAULT — Service Booking Enquiry Received',
    '',
    `Dear ${booking.customerName},`,
    '',
    'Thank you for submitting a service booking enquiry with BIOVAULT.',
    'Status: Pending Review',
    `Booking Reference: ${booking.bookingId}`,
    `Service: ${booking.serviceNameSnapshot}`,
    `Quantity: ${booking.quantity}`,
    `Sample Type: ${booking.sampleType}`,
    `Preferred Date: ${dateText}`,
    `Location: ${locationText}`,
    ...(receiptUrl ? ['', `View your booking receipt: ${receiptUrl}`] : []),
    '',
    'Note: This submission is an enquiry and does not confirm service availability or delivery dates.',
  ].join('\n');

  return { html, text };
}

function buildInternalEmailContent(booking) {
  const dateText = formatPreferredDate(booking.preferredDate);
  const locationText = booking.location?.trim() || 'Not specified';

  const html = `
    <div style="font-family: Arial, sans-serif; color: #24212B; max-width: 600px;">
      <h2 style="color: #513758;">New BIOVAULT Booking Enquiry: ${escapeHtml(booking.bookingId)}</h2>
      <ul>
        <li><strong>Customer:</strong> ${escapeHtml(booking.customerName)}</li>
        <li><strong>Email:</strong> ${escapeHtml(booking.email)}</li>
        <li><strong>Phone:</strong> ${escapeHtml(booking.phone)}</li>
        <li><strong>Organisation:</strong> ${escapeHtml(booking.organisation || 'Not specified')}</li>
        <li><strong>Location:</strong> ${escapeHtml(locationText)}</li>
        <li><strong>Service:</strong> ${escapeHtml(booking.serviceNameSnapshot)}</li>
        <li><strong>Sample Type:</strong> ${escapeHtml(booking.sampleType)}</li>
        <li><strong>Quantity:</strong> ${escapeHtml(booking.quantity)}</li>
        <li><strong>Preferred Date:</strong> ${escapeHtml(dateText)}</li>
        <li><strong>Email Consent:</strong> ${booking.emailConsent ? 'Yes' : 'No'}</li>
        <li><strong>WhatsApp Consent:</strong> ${booking.whatsappConsent ? 'Yes' : 'No'}</li>
      </ul>
    </div>
  `;

  const text = [
    `New BIOVAULT Booking Enquiry: ${booking.bookingId}`,
    `Customer: ${booking.customerName}`,
    `Email: ${booking.email}`,
    `Phone: ${booking.phone}`,
    `Organisation: ${booking.organisation || 'Not specified'}`,
    `Location: ${locationText}`,
    `Service: ${booking.serviceNameSnapshot}`,
    `Sample Type: ${booking.sampleType}`,
    `Quantity: ${booking.quantity}`,
    `Preferred Date: ${dateText}`,
    `Email Consent: ${booking.emailConsent ? 'Yes' : 'No'}`,
    `WhatsApp Consent: ${booking.whatsappConsent ? 'Yes' : 'No'}`,
  ].join('\n');

  return { html, text };
}

/**
 * Sends booking confirmation & internal notification emails via Resend when configured.
 * Never throws: returns explicit notification statuses so booking persistence is never lost.
 */
export async function dispatchBookingEmails(booking, { receiptUrl = '' } = {}) {
  const hasResendConfig = Boolean(env.resendApiKey && env.emailFrom);

  if (!hasResendConfig) {
    return {
      emailNotificationStatus: booking.emailConsent ? 'not_configured' : 'skipped',
      internalNotificationStatus: 'not_configured',
    };
  }

  const resend = new Resend(env.resendApiKey);
  let emailNotificationStatus = booking.emailConsent ? 'pending' : 'skipped';
  let internalNotificationStatus = env.bookingNotificationEmail ? 'pending' : 'not_configured';

  if (booking.emailConsent) {
    try {
      const { html, text } = buildCustomerEmailContent(booking, receiptUrl);
      const { error } = await resend.emails.send({
        from: env.emailFrom,
        to: booking.email,
        ...(env.emailReplyTo ? { replyTo: env.emailReplyTo } : {}),
        subject: `BIOVAULT Booking Enquiry Received (${booking.bookingId})`,
        html,
        text,
      });
      emailNotificationStatus = error ? 'failed' : 'sent';
      if (error) {
        console.warn('[email] Customer confirmation failed:', error.message || 'Resend error');
      }
    } catch (error) {
      emailNotificationStatus = 'failed';
      console.warn('[email] Customer confirmation exception:', error?.message || 'Unknown error');
    }
  }

  if (env.bookingNotificationEmail) {
    try {
      const { html, text } = buildInternalEmailContent(booking);
      const { error } = await resend.emails.send({
        from: env.emailFrom,
        to: env.bookingNotificationEmail,
        subject: `[BIOVAULT] New Booking Enquiry ${booking.bookingId}`,
        html,
        text,
      });
      internalNotificationStatus = error ? 'failed' : 'sent';
      if (error) {
        console.warn('[email] Internal notification failed:', error.message || 'Resend error');
      }
    } catch (error) {
      internalNotificationStatus = 'failed';
      console.warn('[email] Internal notification exception:', error?.message || 'Unknown error');
    }
  }

  return {
    emailNotificationStatus,
    internalNotificationStatus,
  };
}
