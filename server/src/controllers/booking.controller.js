import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { isDatabaseConnected } from '../config/db.js';
import Guard from '../models/Guard.js';

import Booking from '../models/Booking.js';
import Service from '../models/Service.js';
import { dispatchBookingNotifications } from '../services/email/emailService.js';
import { buildWhatsAppClickToChat } from '../services/whatsappService.js';
import { generateQuotationPdfBuffer } from '../services/pdfService.js';
import { verifyReceiptToken } from '../helpers/receiptTokenHelper.js';
import { generateReceiptTokenPair } from '../utils/tokenUtils.js';
import { sanitizeString } from '../utils/sanitize.js';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_REGEX = /^[0-9]{10}$/;
const ORGANISATION_REGEX = /^[A-Za-z\s&'.-]+$/;
const SAMPLE_TYPE_REGEX = /^[A-Za-z\s'().-]+$/;
const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const RECEIPT_TTL_DAYS = 90;

function generateBookingReference() {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const randomPart = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `BV-${datePart}-${randomPart}`;
}

function parseOptionalPreferredDate(rawDate) {
  if (rawDate === undefined || rawDate === null || String(rawDate).trim() === '') {
    return { valid: true, value: null };
  }

  const trimmed = String(rawDate).trim();
  if (!DATE_ONLY_REGEX.test(trimmed)) {
    return { valid: false, message: 'Preferred date must be in YYYY-MM-DD format.' };
  }

  const parsed = new Date(`${trimmed}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) {
    return { valid: false, message: 'Preferred date is invalid.' };
  }

  const todayUtc = new Date();
  todayUtc.setUTCHours(0, 0, 0, 0);
  if (parsed < todayUtc) {
    return { valid: false, message: 'Preferred date cannot be in the past.' };
  }

  return { valid: true, value: parsed };
}

function formatSafeReceiptPayload(booking, whatsappMeta) {
  return {
    bookingId: booking.bookingId,
    customerName: booking.customerName,
    serviceName: booking.serviceNameSnapshot,
    serviceSlug: booking.serviceSlug,
    quantity: booking.quantity,
    services: Array.isArray(booking.services) ? booking.services : undefined,
    subtotal: typeof booking.subtotal === 'number' ? booking.subtotal : 0,
    estimatedTotal: typeof booking.estimatedTotal === 'number' ? booking.estimatedTotal : 0,
    currency: booking.currency || 'INR',
    quotationType: booking.quotationType || 'ESTIMATE',
    sampleType: booking.sampleType,
    preferredDate: booking.preferredDate
      ? new Date(booking.preferredDate).toISOString().slice(0, 10)
      : null,
    location: booking.location || null,
    status: booking.status,
    emailConsent: booking.emailConsent,
    whatsappConsent: booking.whatsappConsent,
    emailNotificationStatus: booking.emailNotificationStatus,
    whatsappNotificationStatus: booking.whatsappNotificationStatus,
    createdAt: booking.createdAt,
    whatsapp: whatsappMeta,
  };
}

export async function createBooking(request, response, next) {
  try {
    if (!isDatabaseConnected()) {
      return response.status(503).json({
        error: {
          message:
            'Database connection is currently unavailable. Your booking could not be saved. Please try again shortly.',
        },
      });
    }

    const body = request.body;

    // Honeypot spam protection
    if (typeof body.website === 'string' && body.website.trim().length > 0) {
      return response.status(400).json({
        error: { message: 'Invalid booking submission.' },
      });
    }

    const customerName = sanitizeString(body.customerName, 120);
    const email = sanitizeString(body.email, 160).toLowerCase();
    const phone = sanitizeString(body.phone, 30);
    const organisation = sanitizeString(body.organisation, 160);
    const location = sanitizeString(body.location, 200);
    const sampleType = sanitizeString(body.sampleType, 120);
    const sampleDescription = sanitizeString(body.sampleDescription, 1000);
    const additionalRequirements = sanitizeString(body.additionalRequirements, 1500);

    // ----- Parse payload -----
  const servicesPayload = Array.isArray(body.services) ? body.services : null;
  const emailConsent = body.emailConsent === true;
  const whatsappConsent = body.whatsappConsent === true;

  // Compute duplicate submission key (order‑independent)
  let duplicateKey = '';
  if (servicesPayload && servicesPayload.length > 0) {
    const parts = servicesPayload.map((it) => {
      const sid = sanitizeString(it.serviceId || '', 80);
      const slug = sanitizeString(it.serviceSlug || '', 160).toLowerCase();
      const qty = Number(it.quantity);
      // Prefer ID if valid, else slug
      const identifier = sid && mongoose.Types.ObjectId.isValid(sid) ? sid : slug;
      return `${identifier}:${qty}`;
    });
    // Sort to make order‑independent
    duplicateKey = parts.sort().join('|');
  } else {
    // Legacy single‑service path
    const rawServiceId = sanitizeString(body.serviceId, 80);
    const rawServiceSlug = sanitizeString(body.serviceSlug, 160).toLowerCase();
    const quantity = Number(body.quantity);
    const identifier = rawServiceId && mongoose.Types.ObjectId.isValid(rawServiceId) ? rawServiceId : rawServiceSlug;
    duplicateKey = `${identifier}:${quantity}`;
  }

  // ---- Atomic duplicate‑submission guard ----
  // Acquire guard atomically, respecting expiry.
  const now = new Date();
  const guardExpiry = new Date(now.getTime() + 30 * 1000);
  try {
    await Guard.findOneAndUpdate(
      {
        email,
        duplicateKey,
        $or: [
          { expiresAt: { $lte: now } },
          { expiresAt: { $exists: false } },
        ],
      },
      { $set: { expiresAt: guardExpiry } },
      { upsert: true, new: true, rawResult: true },
    );
  } catch (e) {
    // Duplicate key error means an unexpired guard already exists.
    if (e.code === 11000) {
      return response
        .status(409)
        .json({ error: { message: 'Duplicate booking submission detected.' } });
    }
    return next(e);
  }


    // ----- Validation -----
    if (customerName.length < 2) {
      return response.status(400).json({ error: { message: 'Full name is required (minimum 2 characters).' } });
    }
    if (!EMAIL_REGEX.test(email)) {
      return response.status(400).json({ error: { message: 'A valid email address is required.' } });
    }
    if (!PHONE_REGEX.test(phone)) {
      return response.status(400).json({ error: { message: 'Phone number must contain exactly 10 digits (0–9 only).' } });
    }
    if (organisation && !ORGANISATION_REGEX.test(organisation)) {
      return response.status(400).json({
        error: { message: "Institution / Organisation may only contain English letters, spaces, &, -, ', and ." },
      });
    }
    if (!sampleType) {
      return response.status(400).json({ error: { message: 'Sample type is required.' } });
    }
    if (sampleType.length < 2 || !SAMPLE_TYPE_REGEX.test(sampleType) || !/[A-Za-z]/.test(sampleType)) {
      return response.status(400).json({
        error: {
          message:
            'Sample type may only contain English letters, spaces, hyphens, apostrophes, periods, and parentheses (no numbers or special characters).',
        },
      });
    }
    if (!emailConsent) {
      return response.status(400).json({
        error: { message: 'Email confirmation consent is required to submit a booking.' },
      });
    }

    let servicesArray = [];
    let subtotal = 0;

    if (servicesPayload) {
      // Multi‑service flow
      for (const item of servicesPayload) {
        const itemServiceId = sanitizeString(item.serviceId || '', 80);
        const itemServiceSlug = sanitizeString(item.serviceSlug || '', 160).toLowerCase();
        const itemQuantity = Number(item.quantity);
        if (!itemServiceId && !itemServiceSlug) {
          return response.status(400).json({ error: { message: 'Each selected service must have an ID or slug.' } });
        }
        if (!Number.isInteger(itemQuantity) || itemQuantity < 1 || itemQuantity > 10000) {
          return response.status(400).json({ error: { message: 'Quantity must be a positive whole number (1–10000) for each service.' } });
        }
        // Resolve service record
        const svcQuery = { isActive: true };
        if (itemServiceId && mongoose.Types.ObjectId.isValid(itemServiceId)) {
          svcQuery._id = itemServiceId;
        } else if (itemServiceSlug) {
          svcQuery.slug = itemServiceSlug;
        } else {
          return response.status(400).json({ error: { message: 'Invalid service identifier in services list.' } });
        }
        const svc = await Service.findOne(svcQuery).lean();
        if (!svc) {
          return response.status(404).json({ error: { message: 'One of the selected services was not found or is inactive.' } });
        }
        const unitPrice = typeof svc.price === 'number' && svc.price !== null ? svc.price : 0;
        const lineTotal = svc.priceStatus === 'quote_only' ? 0 : unitPrice * itemQuantity;
        subtotal += lineTotal;
        servicesArray.push({
          serviceId: svc._id,
          serviceNameSnapshot: svc.name,
          serviceSlug: svc.slug,
          quantity: itemQuantity,
          unitPriceSnapshot: unitPrice,
          lineTotal,
          priceStatus: svc.priceStatus,
        });
      }
    } else {
      // Single‑service fallback (original behaviour)
      const rawServiceId = sanitizeString(body.serviceId, 80);
      const rawServiceSlug = sanitizeString(body.serviceSlug, 160).toLowerCase();
      const quantity = Number(body.quantity);
      if (!rawServiceId && !rawServiceSlug) {
        return response.status(400).json({ error: { message: 'Please select a service.' } });
      }
      if (!Number.isInteger(quantity) || quantity < 1 || quantity > 10000) {
        return response.status(400).json({ error: { message: 'Quantity must be a positive whole number (1–10000).' } });
      }
      // Resolve single service
      const svcQuery = { isActive: true };
      if (rawServiceId && mongoose.Types.ObjectId.isValid(rawServiceId)) {
        svcQuery._id = rawServiceId;
      } else if (rawServiceSlug) {
        svcQuery.slug = rawServiceSlug;
      } else {
        return response.status(400).json({ error: { message: 'Invalid service identifier.' } });
      }
      const svc = await Service.findOne(svcQuery).lean();
      if (!svc) {
        return response.status(404).json({ error: { message: 'Selected service was not found or is currently inactive.' } });
      }
      const unitPrice = typeof svc.price === 'number' && svc.price !== null ? svc.price : 0;
      const lineTotal = svc.priceStatus === 'quote_only' ? 0 : unitPrice * quantity;
      subtotal = lineTotal;
      servicesArray = [{
        serviceId: svc._id,
        serviceNameSnapshot: svc.name,
        serviceSlug: svc.slug,
        quantity,
        unitPriceSnapshot: unitPrice,
        lineTotal,
        priceStatus: svc.priceStatus,
      }];
    }


    const dateCheck = parseOptionalPreferredDate(body.preferredDate);
    if (!dateCheck.valid) {
      return response.status(400).json({
        error: { message: dateCheck.message },
      });
    }

    let bookingId = generateBookingReference();
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const exists = await Booking.exists({ bookingId });
      if (!exists) break;
      bookingId = generateBookingReference();
    }

    const { token: receiptToken, hash: receiptTokenHash } = generateReceiptTokenPair();
    const receiptTokenExpiresAt = new Date(
      Date.now() + RECEIPT_TTL_DAYS * 24 * 60 * 60 * 1000,
    );

    const whatsappMeta = buildWhatsAppClickToChat({
      bookingId,
      whatsappConsent,
    });

    // Derive backward-compat single-service fields from servicesArray[0]
    const primaryService = servicesArray[0] || {};

    const created = await Booking.create({
      bookingId,
      customerName,
      email,
      phone,
      organisation,
      location,
      // Multi-service snapshot
      services: servicesArray,
      subtotal,
      estimatedTotal: subtotal,
      // Backward-compat single-service fields (populated from first service)
      serviceId: primaryService.serviceId || undefined,
      serviceNameSnapshot: primaryService.serviceNameSnapshot || undefined,
      serviceSlug: primaryService.serviceSlug || undefined,
      quantity: primaryService.quantity || undefined,
      sampleType,
      sampleDescription,
      additionalRequirements,
      preferredDate: dateCheck.value,
      emailConsent,
      whatsappConsent,
      status: 'pending',
      emailNotificationStatus: emailConsent ? 'pending' : 'skipped',
      internalNotificationStatus: 'pending',
      whatsappNotificationStatus: whatsappMeta.status,
      receiptTokenHash,
      receiptTokenExpiresAt,
    });

    // Secondary operation: dispatch customer & internal notifications independently after DB persistence
    try {
      const emailOutcome = await dispatchBookingNotifications(created);
      created.emailNotificationStatus = emailOutcome.emailNotificationStatus;
      created.internalNotificationStatus = emailOutcome.internalNotificationStatus;
      created.customerEmailSentAt = emailOutcome.customerEmailSentAt;
      created.adminEmailSentAt = emailOutcome.adminEmailSentAt;
      created.customerEmailErrorCode = emailOutcome.customerEmailErrorCode;
      created.adminEmailErrorCode = emailOutcome.adminEmailErrorCode;
      await created.save();
    } catch {
      // Email notification or status-update failure must never invalidate a saved booking
    }

    return response.status(201).json({
      message: 'Booking enquiry submitted successfully.',
      receiptToken,
      booking: formatSafeReceiptPayload(created, whatsappMeta),
      whatsapp: whatsappMeta,
    });
  } catch (error) {
    return next(error);
  }
}

export async function getBookingReceipt(request, response, next) {
  try {
    const { booking, error } = await verifyReceiptToken(request);
    if (error) {
      return response.status(error.status).json({ error: { message: error.message } });
    }

    const whatsappMeta = buildWhatsAppClickToChat({
      bookingId: booking.bookingId,
      whatsappConsent: booking.whatsappConsent,
    });

    return response.status(200).json({
      booking: formatSafeReceiptPayload(booking, whatsappMeta),
      whatsapp: whatsappMeta,
    });
  } catch (error) {
    return next(error);
  }
}

export async function downloadBookingQuotationPdf(request, response, next) {
  try {
    const { booking, error } = await verifyReceiptToken(request);
    if (error) {
      return response.status(error.status).json({ error: { message: error.message } });
    }

    const pdfBuffer = await generateQuotationPdfBuffer(booking);
    const filename = `BIOVAULT-Quotation-${booking.bookingId}.pdf`;

    response.setHeader('Content-Type', 'application/pdf');
    response.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    response.setHeader('Cache-Control', 'no-store');
    return response.status(200).send(pdfBuffer);
  } catch (error) {
    return next(error);
  }
}
