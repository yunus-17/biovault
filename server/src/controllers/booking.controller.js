import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { isDatabaseConnected } from '../config/db.js';
import Guard from '../models/Guard.js';
import Booking from '../models/Booking.js';
import Service from '../models/Service.js';
import { validateEmailConfig } from '../services/email/emailService.js';
import { buildBookingOutboxJobDocs } from '../services/email/emailOutboxService.js';
import { nudgeOutboxWorker } from '../services/email/emailOutboxWorker.js';
import { buildWhatsAppClickToChat } from '../services/whatsappService.js';
import { generateQuotationPdfBuffer } from '../services/pdfService.js';
import { verifyReceiptToken } from '../helpers/receiptTokenHelper.js';
import { deriveVersionedReceiptToken } from '../utils/tokenUtils.js';
import {
  computeCanonicalBookingFingerprint,
  normalizeBookingServices,
} from '../utils/fingerprint.js';
import {
  abandonIdempotencySession,
  acquireBookingLease,
  commitBookingWithTransaction,
  getIdempotencyStatus,
  initIdempotencySession,
} from '../services/bookingIdempotencyService.js';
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

export function formatSafeReceiptPayload(booking, whatsappMeta) {
  const resolvedWhatsapp =
    whatsappMeta ||
    buildWhatsAppClickToChat({
      bookingId: booking.bookingId,
      whatsappConsent: booking.whatsappConsent,
    });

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
    whatsapp: resolvedWhatsapp,
  };
}

function sendStructuredIdempotencyError(response, error) {
  if (error.retryAfter) {
    response.setHeader('Retry-After', String(error.retryAfter));
  }
  return response.status(error.status).json({
    error: {
      code: error.code || 'IDEMPOTENCY_ERROR',
      message: error.message,
      ...(error.retryAfter ? { retryAfter: error.retryAfter } : {}),
    },
  });
}

/**
 * Legacy 30-second Guard observation hook (migration coexistence).
 * Never rejects legitimate enquiries carrying persistent idempotency credentials.
 */
async function observeLegacyGuardTelemetry(email, normalizedServices, GuardModel = Guard) {
  try {
    if (!email || !Array.isArray(normalizedServices) || normalizedServices.length === 0) return;
    const duplicateKey = normalizedServices
      .map((item) => `${item.canonicalId}:${item.quantity}`)
      .sort()
      .join('|');
    const activeGuard = await GuardModel.exists({
      email,
      duplicateKey,
      expiresAt: { $gt: new Date() },
    });
    if (activeGuard) {
      console.info('[guard-observation] Legacy service-key match bypassed safely under persistent idempotency.');
    }
  } catch {
    // Observation telemetry must never interfere with booking persistence
  }
}

export function createInitIdempotencyHandler(deps = {}) {
  return async function initBookingIdempotency(request, response, next) {
    try {
      if (!isDatabaseConnected() && !deps.models) {
        return response.status(503).json({
          error: {
            code: 'DATABASE_UNAVAILABLE',
            message: 'Database connection is currently unavailable. Please try again shortly.',
          },
        });
      }

      const initRequestId = sanitizeString(request.get('x-init-request-id'), 80);
      const recoveryToken = sanitizeString(request.get('x-recovery-token'), 200);

      const result = await initIdempotencySession({
        initRequestId,
        recoveryToken,
        nowFn: deps.nowFn,
        models: deps.models,
      });

      return response.status(result.statusCode).json({
        idempotencyKey: result.idempotencyKey,
        status: result.status,
      });
    } catch (error) {
      if (error?.status) {
        return sendStructuredIdempotencyError(response, error);
      }
      return next(error);
    }
  };
}

export function createGetIdempotencyStatusHandler(deps = {}) {
  return async function getBookingIdempotencyStatus(request, response, next) {
    try {
      if (!isDatabaseConnected() && !deps.models) {
        return response.status(503).json({
          error: {
            code: 'DATABASE_UNAVAILABLE',
            message: 'Database connection is currently unavailable. Please try again shortly.',
          },
        });
      }

      const key = sanitizeString(request.params.key, 80);
      const recoveryToken = sanitizeString(request.get('x-recovery-token'), 200);

      const statusResult = await getIdempotencyStatus({
        key,
        recoveryToken,
        nowFn: deps.nowFn,
        secretRegistry: deps.secretRegistry,
        models: deps.models,
      });

      if (!statusResult) {
        return response.status(404).json({
          status: 'not_found',
          error: {
            code: 'IDEMPOTENCY_SESSION_NOT_FOUND',
            message: 'Submission session not found.',
          },
        });
      }

      if (statusResult.status === 'completed') {
        const whatsappMeta = buildWhatsAppClickToChat({
          bookingId: statusResult.booking.bookingId,
          whatsappConsent: statusResult.booking.whatsappConsent,
        });
        response.setHeader('Cache-Control', 'no-store');
        return response.status(200).json({
          status: 'completed',
          bookingId: statusResult.bookingId,
          receiptToken: statusResult.receiptToken,
          booking: formatSafeReceiptPayload(statusResult.booking, whatsappMeta),
          whatsapp: whatsappMeta,
        });
      }

      response.setHeader('Cache-Control', 'no-store');
      return response.status(200).json(statusResult);
    } catch (error) {
      if (error?.status) {
        return sendStructuredIdempotencyError(response, error);
      }
      return next(error);
    }
  };
}

export function createAbandonIdempotencyHandler(deps = {}) {
  return async function abandonBookingEnquiry(request, response, next) {
    try {
      if (!isDatabaseConnected() && !deps.models) {
        return response.status(503).json({
          error: {
            code: 'DATABASE_UNAVAILABLE',
            message: 'Database connection is currently unavailable. Please try again shortly.',
          },
        });
      }

      const key = sanitizeString(request.params.key, 80);
      const recoveryToken = sanitizeString(request.get('x-recovery-token'), 200);

      const result = await abandonIdempotencySession({
        key,
        recoveryToken,
        nowFn: deps.nowFn,
        models: deps.models,
      });

      return response.status(200).json(result);
    } catch (error) {
      if (error?.status) {
        return sendStructuredIdempotencyError(response, error);
      }
      return next(error);
    }
  };
}

export function createBookingHandler(deps = {}) {
  const emailConfigValidator = deps.emailConfigValidator || validateEmailConfig;
  const outboxNudger = deps.outboxNudger || nudgeOutboxWorker;
  const BookingModel = deps.models?.Booking || Booking;
  const ServiceModel = deps.models?.Service || Service;
  const GuardModel = deps.models?.Guard || Guard;

  return async function createBooking(request, response, next) {
    try {
      if (!isDatabaseConnected() && !deps.models) {
        return response.status(503).json({
          error: {
            code: 'DATABASE_UNAVAILABLE',
            message:
              'Database connection is currently unavailable. Your booking could not be saved. Please try again shortly.',
          },
        });
      }

      const body = request.body || {};

      // Honeypot spam protection
      if (typeof body.website === 'string' && body.website.trim().length > 0) {
        return response.status(400).json({
          error: { code: 'INVALID_SUBMISSION', message: 'Invalid booking submission.' },
        });
      }

      const idempotencyKey = sanitizeString(request.get('idempotency-key'), 80);
      const recoveryToken = sanitizeString(request.get('x-recovery-token'), 200);

      if (!idempotencyKey || !recoveryToken) {
        return response.status(400).json({
          error: {
            code: 'IDEMPOTENCY_CREDENTIALS_REQUIRED',
            message: 'Initialized submission credentials (Idempotency-Key and X-Recovery-Token) are required.',
          },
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

      const emailConsent = body.emailConsent === true;
      const whatsappConsent = body.whatsappConsent === true;
      const normalizedServices = normalizeBookingServices(body);
      const requestFingerprint = computeCanonicalBookingFingerprint(body);

      // ----- Input Validation BEFORE touching lease state -----
      if (customerName.length < 2) {
        return response.status(400).json({
          error: { code: 'INVALID_INPUT', message: 'Full name is required (minimum 2 characters).' },
        });
      }
      if (!EMAIL_REGEX.test(email)) {
        return response.status(400).json({
          error: { code: 'INVALID_INPUT', message: 'A valid email address is required.' },
        });
      }
      if (!PHONE_REGEX.test(phone)) {
        return response.status(400).json({
          error: { code: 'INVALID_INPUT', message: 'Phone number must contain exactly 10 digits (0–9 only).' },
        });
      }
      if (organisation && !ORGANISATION_REGEX.test(organisation)) {
        return response.status(400).json({
          error: {
            code: 'INVALID_INPUT',
            message: "Institution / Organisation may only contain English letters, spaces, &, -, ', and .",
          },
        });
      }
      if (!sampleType) {
        return response.status(400).json({
          error: { code: 'INVALID_INPUT', message: 'Sample type is required.' },
        });
      }
      if (sampleType.length < 2 || !SAMPLE_TYPE_REGEX.test(sampleType) || !/[A-Za-z]/.test(sampleType)) {
        return response.status(400).json({
          error: {
            code: 'INVALID_INPUT',
            message:
              'Sample type may only contain English letters, spaces, hyphens, apostrophes, periods, and parentheses (no numbers or special characters).',
          },
        });
      }
      if (!emailConsent) {
        return response.status(400).json({
          error: {
            code: 'INVALID_INPUT',
            message: 'Email confirmation consent is required to submit a booking.',
          },
        });
      }
      if (normalizedServices.length === 0) {
        return response.status(400).json({
          error: { code: 'INVALID_INPUT', message: 'Please select at least one service.' },
        });
      }
      for (const item of normalizedServices) {
        if (!Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 10000) {
          return response.status(400).json({
            error: {
              code: 'INVALID_INPUT',
              message: 'Quantity must be a positive whole number (1–10000) for each service.',
            },
          });
        }
      }

      const dateCheck = parseOptionalPreferredDate(body.preferredDate);
      if (!dateCheck.valid) {
        return response.status(400).json({
          error: { code: 'INVALID_INPUT', message: dateCheck.message },
        });
      }

      // Passive observation-only check for legacy Guard (never blocks distinct enquiries)
      await observeLegacyGuardTelemetry(email, normalizedServices, GuardModel);

      // ----- Step 1: Acquire Idempotency Execution Lease or Replay Completed -----
      const leaseResult = await acquireBookingLease({
        key: idempotencyKey,
        recoveryToken,
        requestFingerprint,
        workerId: deps.workerId,
        nowFn: deps.nowFn,
        secretRegistry: deps.secretRegistry,
        models: deps.models,
      });

      if (leaseResult.action === 'replay') {
        const whatsappMeta = buildWhatsAppClickToChat({
          bookingId: leaseResult.booking.bookingId,
          whatsappConsent: leaseResult.booking.whatsappConsent,
        });
        response.setHeader('X-Idempotent-Replay', 'true');
        response.setHeader('Cache-Control', 'no-store');
        return response.status(200).json({
          message: 'Booking enquiry retrieved successfully.',
          receiptToken: leaseResult.receiptToken,
          booking: formatSafeReceiptPayload(leaseResult.booking, whatsappMeta),
          whatsapp: whatsappMeta,
          idempotentReplay: true,
        });
      }

      // ----- Step 2: Resolve Services & Prepare Immutable Booking Snapshot -----
      const servicesArray = [];
      let subtotal = 0;

      for (const item of normalizedServices) {
        const svcQuery = { isActive: true };
        if (item.serviceId && mongoose.Types.ObjectId.isValid(item.serviceId)) {
          svcQuery._id = item.serviceId;
        } else if (item.serviceSlug) {
          svcQuery.slug = item.serviceSlug;
        } else {
          return response.status(400).json({
            error: { code: 'INVALID_INPUT', message: 'Invalid service identifier in services list.' },
          });
        }

        const svc = await ServiceModel.findOne(svcQuery).lean();
        if (!svc) {
          return response.status(404).json({
            error: {
              code: 'SERVICE_NOT_FOUND',
              message: 'One of the selected services was not found or is inactive.',
            },
          });
        }

        const unitPrice = typeof svc.price === 'number' && svc.price !== null ? svc.price : 0;
        const lineTotal = svc.priceStatus === 'quote_only' ? 0 : unitPrice * item.quantity;
        subtotal += lineTotal;
        servicesArray.push({
          serviceId: svc._id,
          serviceNameSnapshot: svc.name,
          serviceSlug: svc.slug,
          quantity: item.quantity,
          unitPriceSnapshot: unitPrice,
          lineTotal,
          priceStatus: svc.priceStatus,
        });
      }

      const duplicateKey = normalizedServices
        .map((item) => `${item.canonicalId}:${item.quantity}`)
        .sort()
        .join('|');

      const emailConfig = emailConfigValidator();
      const initialCustomerEmailStatus = emailConsent
        ? (emailConfig.configured ? 'pending' : 'not_configured')
        : 'skipped';
      const initialAdminEmailStatus = emailConfig.configured ? 'pending' : 'not_configured';

      // ----- Step 3: Execute Transactional Commit Following Strict 8-Step Ordering + Outbox -----
      const commitResult = await commitBookingWithTransaction({
        idempotencyKey,
        recoveryTokenHash: leaseResult.recoveryTokenHash,
        activeLease: leaseResult.activeLease,
        nowFn: deps.nowFn,
        secretRegistry: deps.secretRegistry,
        models: deps.models,
        formatSafeReceiptPayload: (doc) => formatSafeReceiptPayload(doc),
        buildOutboxJobs: ({ booking, now }) =>
          buildBookingOutboxJobDocs(booking, {
            emailConfig,
            now,
          }),
        buildBookingDocument: async ({ idempotencyKey: cleanKey, session }) => {
          let bookingId = generateBookingReference();
          for (let attempt = 0; attempt < 3; attempt += 1) {
            const existsQuery = BookingModel.exists({ bookingId });
            if (session) existsQuery.session(session);
            const exists = await existsQuery;
            if (!exists) break;
            bookingId = generateBookingReference();
          }

          const derivedToken = deriveVersionedReceiptToken({
            bookingId,
            idempotencyKey: cleanKey,
            secretRegistry: deps.secretRegistry,
          });
          const receiptTokenExpiresAt = new Date(
            Date.now() + RECEIPT_TTL_DAYS * 24 * 60 * 60 * 1000,
          );
          const whatsappMeta = buildWhatsAppClickToChat({
            bookingId,
            whatsappConsent,
          });
          const primaryService = servicesArray[0] || {};

          return {
            derivedToken,
            docData: {
              bookingId,
              idempotencyKey: cleanKey,
              duplicateKey,
              customerName,
              email,
              phone,
              organisation,
              location,
              services: servicesArray,
              subtotal,
              estimatedTotal: subtotal,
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
              emailNotificationStatus: initialCustomerEmailStatus,
              internalNotificationStatus: initialAdminEmailStatus,
              whatsappNotificationStatus: whatsappMeta.status,
              receiptTokenHash: derivedToken.hash,
              receiptTokenExpiresAt,
              receiptTokenVersion: derivedToken.version,
            },
          };
        },
      });

      const { booking: committedBooking, receiptToken, idempotentReplay } = commitResult;

      if (idempotentReplay) {
        const whatsappMeta = buildWhatsAppClickToChat({
          bookingId: committedBooking.bookingId,
          whatsappConsent: committedBooking.whatsappConsent,
        });
        response.setHeader('X-Idempotent-Replay', 'true');
        response.setHeader('Cache-Control', 'no-store');
        return response.status(200).json({
          message: 'Booking enquiry retrieved successfully.',
          receiptToken,
          booking: formatSafeReceiptPayload(committedBooking, whatsappMeta),
          whatsapp: whatsappMeta,
          idempotentReplay: true,
        });
      }

      // ----- Step 4: Nudge Durable Outbox Worker (Non-Blocking; Strictly Outside Transaction) -----
      if (emailConfig.configured && typeof outboxNudger === 'function') {
        try {
          outboxNudger();
        } catch {
          // Worker nudge failure must never affect saved booking or HTTP 201 response
        }
      }

      const whatsappMeta = buildWhatsAppClickToChat({
        bookingId: committedBooking.bookingId,
        whatsappConsent: committedBooking.whatsappConsent,
      });

      response.setHeader('Cache-Control', 'no-store');
      return response.status(201).json({
        message: 'Booking enquiry submitted successfully.',
        receiptToken,
        booking: formatSafeReceiptPayload(committedBooking, whatsappMeta),
        whatsapp: whatsappMeta,
      });
    } catch (error) {
      if (error?.status) {
        return sendStructuredIdempotencyError(response, error);
      }
      return next(error);
    }
  };
}

export const initBookingIdempotency = createInitIdempotencyHandler();
export const getBookingIdempotencyStatus = createGetIdempotencyStatusHandler();
export const abandonBookingEnquiry = createAbandonIdempotencyHandler();
export const createBooking = createBookingHandler();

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
