import crypto from 'node:crypto';
import { sanitizeString } from '../utils/sanitize.js';
import Guard from '../models/Guard.js';
import Enquiry from '../models/Enquiry.js';
import { sendEmail, validateEmailConfig } from '../services/email/emailService.js';
import { buildContactEnquiryNotificationEmail } from '../services/email/templates/contactEnquiryNotification.js';
import { env } from '../config/env.js';

// Re‑use the same regexes as booking.controller for consistency
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_REGEX = /^[0-9]{10}$/;

/** Generate a reference similar to booking IDs but prefixed with ENQ */
function generateEnquiryReference() {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const randomPart = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `ENQ-${datePart}-${randomPart}`;
}

/** Create a new contact enquiry */
export async function createEnquiry(request, response, next) {
  try {
    const body = request.body;

    // Honeypot field – must be empty
    if (typeof body.website === 'string' && body.website.trim().length > 0) {
      return response.status(400).json({ error: { message: 'Invalid enquiry submission.' } });
    }

    // Required fields with sanitisation
    const fullName = sanitizeString(body.fullName, 120);
    const email = sanitizeString(body.email, 160).toLowerCase();
    const phone = sanitizeString(body.phone, 30);
    const institution = sanitizeString(body.institution || '', 160);
    const subject = sanitizeString(body.subject, 200);
    const message = sanitizeString(body.message, 5000);

    // Basic validation
    if (!fullName || fullName.length < 2) {
      return response.status(400).json({ error: { message: 'Full name is required (minimum 2 characters).' } });
    }
    if (!EMAIL_REGEX.test(email)) {
      return response.status(400).json({ error: { message: 'A valid email address is required.' } });
    }
    if (!PHONE_REGEX.test(phone)) {
      return response.status(400).json({ error: { message: 'Phone number must contain exactly 10 digits.' } });
    }
    if (!subject) {
      return response.status(400).json({ error: { message: 'Subject is required.' } });
    }
    if (!message) {
      return response.status(400).json({ error: { message: 'Message is required.' } });
    }

    // Duplicate‑submission guard – limit to one per email+subject every 30 s
    const guardKey = `${email}:${subject}`;
    const now = new Date();
    const guardExpiry = new Date(now.getTime() + 30 * 1000);
    try {
      await Guard.findOneAndUpdate(
        {
          email,
          duplicateKey: guardKey,
          $or: [
            { expiresAt: { $lte: now } },
            { expiresAt: { $exists: false } },
          ],
        },
        { $set: { expiresAt: guardExpiry } },
        { upsert: true, new: true, rawResult: true },
      );
    } catch (e) {
      if (e.code === 11000) {
        // Guard already exists – rate limit exceeded
        return response.status(429).json({ error: { message: 'Please wait before submitting another enquiry.' } });
      }
      return next(e);
    }

    // Build the enquiry document
    const enquiryReference = generateEnquiryReference();
    const created = await Enquiry.create({
      enquiryReference,
      fullName,
      email,
      phone,
      institution,
      subject,
      message,
    });

    // Determine email notification status
    const emailConfig = validateEmailConfig();
    if (emailConfig.configured) {
      // Set pending and attempt to send
      created.notificationStatus = 'pending';
      await created.save();
      try {
        const { subject, html, text } = buildContactEnquiryNotificationEmail(created);
        const result = await sendEmail({
          to: emailConfig.hasNotificationRecipient ? env.bookingNotificationEmail : [],
          subject,
          html,
          text,
        });
        if (result?.success) {
          created.notificationStatus = 'sent';
          created.notificationSentAt = new Date();
          created.notificationErrorCode = '';
        } else {
          created.notificationStatus = 'failed';
          created.notificationErrorCode = result?.code
            ? result.code.replace(/[^A-Za-z0-9_.-]/g, '').slice(0, 64)
            : 'UNKNOWN';
        }
      } catch (e) {
        created.notificationStatus = 'failed';
        created.notificationErrorCode = e?.code
          ? e.code.replace(/[^A-Za-z0-9_.-]/g, '').slice(0, 64)
          : 'EXCEPTION';
      }
      await created.save();
    }

    return response.status(201).json({
      message: 'Enquiry submitted successfully.',
      enquiryReference: created.enquiryReference,
    });
  } catch (error) {
    return next(error);
  }
}
