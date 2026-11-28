import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { isDatabaseConnected } from '../config/db.js';
import { env } from '../config/env.js';
import Booking from '../models/Booking.js';
import Service from '../models/Service.js';
import { dispatchBookingEmails } from '../services/emailService.js';
import { buildWhatsAppClickToChat } from '../services/whatsappService.js';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_REGEX = /^[+\d\s\-()]{7,30}$/;
const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const RECEIPT_TTL_DAYS = 90;

function sanitizeString(value, maxLength) {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLength);
}

function generateBookingReference() {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const randomPart = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `BV-${datePart}-${randomPart}`;
}

function generateReceiptTokenPair() {
  const token = crypto.randomBytes(32).toString('base64url');
  const hash = crypto.createHash('sha256').update(token).digest('hex');
  return { token, hash };
}

function hashToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

function verifyTokenHash(providedToken, storedHashHex) {
  if (!providedToken || !storedHashHex) return false;
  const candidateHex = hashToken(providedToken);
  const a = Buffer.from(candidateHex, 'hex');
  const b = Buffer.from(storedHashHex, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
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

    const body = request.body || {};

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

    const rawServiceId = sanitizeString(body.serviceId, 80);
    const rawServiceSlug = sanitizeString(body.serviceSlug, 160).toLowerCase();
    const quantity = Number(body.quantity);
    const emailConsent = body.emailConsent === true;
    const whatsappConsent = body.whatsappConsent === true;

    if (customerName.length < 2) {
      return response.status(400).json({
        error: { message: 'Full name is required (minimum 2 characters).' },
      });
    }
    if (!EMAIL_REGEX.test(email)) {
      return response.status(400).json({
        error: { message: 'A valid email address is required.' },
      });
    }
    if (!PHONE_REGEX.test(phone)) {
      return response.status(400).json({
        error: { message: 'A valid phone number is required.' },
      });
    }
    if (!rawServiceId && !rawServiceSlug) {
      return response.status(400).json({
        error: { message: 'Please select a service.' },
      });
    }
    if (sampleType.length < 2) {
      return response.status(400).json({
        error: { message: 'Sample type is required.' },
      });
    }
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 10000) {
      return response.status(400).json({
        error: { message: 'Quantity must be a positive whole number (1–10000).' },
      });
    }

    const dateCheck = parseOptionalPreferredDate(body.preferredDate);
    if (!dateCheck.valid) {
      return response.status(400).json({
        error: { message: dateCheck.message },
      });
    }

    const serviceQuery = { isActive: true };
    if (rawServiceId && mongoose.Types.ObjectId.isValid(rawServiceId)) {
      serviceQuery._id = rawServiceId;
    } else if (rawServiceSlug) {
      serviceQuery.slug = rawServiceSlug;
    } else {
      return response.status(400).json({
        error: { message: 'Invalid service identifier.' },
      });
    }

    const service = await Service.findOne(serviceQuery).lean();
    if (!service) {
      return response.status(404).json({
        error: { message: 'Selected service was not found or is currently inactive.' },
      });
    }

    const thirtySecondsAgo = new Date(Date.now() - 30_000);
    const recentDuplicate = await Booking.findOne({
      email,
      serviceId: service._id,
      sampleType,
      quantity,
      createdAt: { $gte: thirtySecondsAgo },
    })
      .select('bookingId')
      .lean();

    if (recentDuplicate) {
      return response.status(409).json({
        error: {
          message: `A matching booking enquiry (${recentDuplicate.bookingId}) was just submitted. Please wait before submitting again.`,
        },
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

    // Primary operation: persist booking in MongoDB FIRST (hashed token only)
    const created = await Booking.create({
      bookingId,
      customerName,
      email,
      phone,
      organisation,
      location,
      serviceId: service._id,
      serviceNameSnapshot: service.name,
      serviceSlug: service.slug,
      sampleType,
      sampleDescription,
      quantity,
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

    const receiptUrl = `${env.clientOrigin.replace(/\/+$/, '')}/order/receipt/${created.bookingId}?token=${encodeURIComponent(receiptToken)}`;

    // Secondary operation: dispatch notifications after DB persistence
    const emailOutcome = await dispatchBookingEmails(created, { receiptUrl });
    created.emailNotificationStatus = emailOutcome.emailNotificationStatus;
    created.internalNotificationStatus = emailOutcome.internalNotificationStatus;
    await created.save();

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
    if (!isDatabaseConnected()) {
      return response.status(503).json({
        error: {
          message: 'Database connection is currently unavailable. Please try again shortly.',
        },
      });
    }

    const bookingId = sanitizeString(request.params.bookingId, 60).toUpperCase();
    const rawToken =
      sanitizeString(request.query.token, 256) ||
      sanitizeString(request.get('x-receipt-token'), 256);

    if (!bookingId || !rawToken) {
      return response.status(401).json({
        error: { message: 'Valid booking reference and receipt access token are required.' },
      });
    }

    const booking = await Booking.findOne({ bookingId })
      .select('+receiptTokenHash')
      .lean();

    const isExpired =
      booking?.receiptTokenExpiresAt &&
      new Date(booking.receiptTokenExpiresAt).getTime() < Date.now();

    if (!booking || isExpired || !verifyTokenHash(rawToken, booking.receiptTokenHash)) {
      // Uniform error avoids revealing whether a bookingId exists
      return response.status(404).json({
        error: { message: 'Receipt not found or access token is invalid or expired.' },
      });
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
