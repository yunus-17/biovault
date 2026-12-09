import crypto from 'node:crypto';
import mongoosePkg from 'mongoose';
import { isDatabaseConnected } from '../config/db.js';
import EmailOutbox from '../models/EmailOutbox.js';
import Enquiry from '../models/Enquiry.js';
import Guard from '../models/Guard.js';
import { buildEnquiryOutboxJobDoc } from '../services/email/emailOutboxService.js';
import { nudgeOutboxWorker } from '../services/email/emailOutboxWorker.js';
import { validateEmailConfig } from '../services/email/emailService.js';
import { sanitizeString } from '../utils/sanitize.js';

// Re‑use the same regexes as booking.controller for consistency
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_REGEX = /^[0-9]{10}$/;

/** Generate a reference similar to booking IDs but prefixed with ENQ */
function generateEnquiryReference() {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const randomPart = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `ENQ-${datePart}-${randomPart}`;
}

export function createEnquiryHandler(deps = {}) {
  const mongoose = deps.models?.mongoose || mongoosePkg;
  const GuardModel = deps.models?.Guard || Guard;
  const EnquiryModel = deps.models?.Enquiry || Enquiry;
  const EmailOutboxModel = deps.models?.EmailOutbox || EmailOutbox;
  const emailConfigValidator = deps.emailConfigValidator || validateEmailConfig;
  const outboxNudger = deps.outboxNudger || nudgeOutboxWorker;

  /** Create a new contact enquiry */
  return async function createEnquiry(request, response, next) {
    try {
      if (!isDatabaseConnected() && !deps.models) {
        return response.status(503).json({
          error: {
            message:
              'Database connection is currently unavailable. Your enquiry could not be saved. Please try again shortly.',
          },
        });
      }

      const body = request.body || {};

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

      // Duplicate‑submission guard – limit to one per email+subject every 30 s
      const guardKey = `${email}:${subject}`;
      const now = new Date();
      const guardExpiry = new Date(now.getTime() + 30 * 1000);
      try {
        await GuardModel.findOneAndUpdate(
          {
            email,
            duplicateKey: guardKey,
            $or: [
              { expiresAt: { $lte: now } },
              { expiresAt: { $exists: false } },
            ],
          },
          { $set: { expiresAt: guardExpiry } },
          { upsert: true, returnDocument: 'after', rawResult: true },
        );
      } catch (e) {
        if (e.code === 11000) {
          return response.status(429).json({ error: { message: 'Please wait before submitting another enquiry.' } });
        }
        return next(e);
      }

      const emailConfig = emailConfigValidator();
      const hasOutboxWork = Boolean(emailConfig.configured && emailConfig.hasNotificationRecipient);
      const initialNotificationStatus = hasOutboxWork ? 'pending' : 'not_configured';

      let created = null;
      const session = await mongoose.startSession();
      try {
        await session.withTransaction(async () => {
          const txNow = new Date();
          let enquiryReference = generateEnquiryReference();
          for (let attempt = 0; attempt < 3; attempt += 1) {
            const exists = await EnquiryModel.exists({ enquiryReference }).session(session);
            if (!exists) break;
            enquiryReference = generateEnquiryReference();
          }

          const createdDocs = await EnquiryModel.create(
            [
              {
                enquiryReference,
                fullName,
                email,
                phone,
                institution,
                subject,
                message,
                notificationStatus: initialNotificationStatus,
              },
            ],
            { session },
          );
          created = Array.isArray(createdDocs) ? createdDocs[0] : createdDocs;

          if (hasOutboxWork && created) {
            const outboxDoc = buildEnquiryOutboxJobDoc(created, {
              emailConfig,
              now: txNow,
            });
            if (outboxDoc) {
              await EmailOutboxModel.create([outboxDoc], { session });
            }
          }
        });
      } finally {
        await session.endSession();
      }

      if (hasOutboxWork && typeof outboxNudger === 'function') {
        try {
          outboxNudger();
        } catch {
          // Worker nudge failure must never affect saved enquiry or HTTP 201 response
        }
      }

      return response.status(201).json({
        message: 'Enquiry submitted successfully.',
        enquiryReference: created.enquiryReference,
      });
    } catch (error) {
      return next(error);
    }
  };
}

export const createEnquiry = createEnquiryHandler();
