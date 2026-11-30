import mongoose from 'mongoose';
import Booking, { BOOKING_STATUSES } from '../models/Booking.js';
import { recordAuditEvent } from '../services/audit/auditLogger.js';
import { sanitizeString } from '../utils/sanitize.js';
import {
  deliverExport,
  formatIstDateOnly,
  formatIstDateTime,
  MAX_EXPORT_ROWS,
  parseExportFormat,
} from '../utils/exportGenerator.js';

/**
 * Normalizes legacy single-service bookings and multi-service bookings
 * into a consistent services array structure.
 */
function normalizeBooking(b) {
  if (!b) return null;
  let servicesList = [];
  if (Array.isArray(b.services) && b.services.length > 0) {
    servicesList = b.services;
  } else if (b.serviceNameSnapshot) {
    servicesList = [
      {
        serviceNameSnapshot: b.serviceNameSnapshot,
        serviceSlug: b.serviceSlug || '',
        quantity: b.quantity || 1,
        unitPriceSnapshot: null,
        lineTotal: null,
        priceStatus: 'quote_only',
      },
    ];
  }

  return {
    ...b,
    services: servicesList,
  };
}

/**
 * Helper to build an ID lookup query matching either MongoDB _id or human-readable bookingId.
 */
function buildIdQuery(id) {
  const trimmed = String(id || '').trim();
  if (mongoose.Types.ObjectId.isValid(trimmed)) {
    return { $or: [{ _id: trimmed }, { bookingId: trimmed }] };
  }
  return { bookingId: trimmed };
}

/**
 * Build MongoDB filter query for bookings list and export.
 */
function buildBookingFilter(query = {}) {
  const filter = {};

  // Filter by status
  const statusParam = query.status?.trim()?.toLowerCase();
  if (statusParam && statusParam !== 'all' && BOOKING_STATUSES.includes(statusParam)) {
    filter.status = statusParam;
  }

  // Search by booking reference, customer name, email, phone, or institution
  const rawSearch = query.search;
  if (rawSearch && typeof rawSearch === 'string' && rawSearch.trim()) {
    const sanitized = rawSearch.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const searchRegex = new RegExp(sanitized, 'i');
    filter.$or = [
      { bookingId: searchRegex },
      { customerName: searchRegex },
      { email: searchRegex },
      { phone: searchRegex },
      { organisation: searchRegex },
    ];
  }

  // Filter by date range
  const { dateFrom, dateTo } = query;
  if (dateFrom || dateTo) {
    filter.createdAt = {};
    if (dateFrom) {
      const parsedFrom = new Date(dateFrom);
      if (!isNaN(parsedFrom.getTime())) {
        filter.createdAt.$gte = parsedFrom;
      }
    }
    if (dateTo) {
      const parsedTo = new Date(dateTo);
      if (!isNaN(parsedTo.getTime())) {
        parsedTo.setHours(23, 59, 59, 999);
        filter.createdAt.$lte = parsedTo;
      }
    }
  }

  return filter;
}

const BOOKING_EXPORT_COLUMNS = [
  { header: 'Booking Reference', key: 'bookingId', minWidth: 18 },
  { header: 'Customer Name', key: 'customerName', minWidth: 20 },
  { header: 'Email', key: 'email', minWidth: 26 },
  { header: 'Phone', key: 'phone', minWidth: 16 },
  { header: 'Institution / Organisation', key: 'organisation', minWidth: 24 },
  { header: 'Location', key: 'location', minWidth: 18 },
  { header: 'Selected Services & Quantities', key: 'servicesSummary', minWidth: 32, maxWidth: 50, wrapText: true },
  { header: 'Total Sample Quantity', key: 'totalSampleQuantity', minWidth: 18, isNumber: true, numFmt: '#,##0' },
  { header: 'Sample Type', key: 'sampleType', minWidth: 18 },
  { header: 'Sample Description', key: 'sampleDescription', minWidth: 28, maxWidth: 48, wrapText: true },
  { header: 'Booking Status', key: 'status', minWidth: 15 },
  { header: 'Estimated Quotation Amount (INR)', key: 'estimatedTotal', minWidth: 22, isNumber: true, numFmt: '#,##0.00' },
  { header: 'Quotation Type', key: 'quotationType', minWidth: 15 },
  { header: 'Preferred Date', key: 'preferredDate', minWidth: 16 },
  { header: 'Created Date (IST)', key: 'createdAt', minWidth: 24 },
  { header: 'Customer Email Notification', key: 'emailNotificationStatus', minWidth: 22 },
  { header: 'Internal Notification', key: 'internalNotificationStatus', minWidth: 20 },
  { header: 'WhatsApp Notification', key: 'whatsappNotificationStatus', minWidth: 20 },
];

/**
 * List all bookings with search, status filtering, date range filtering, and pagination.
 * Excludes sensitive receipt tokens.
 */
export async function listBookings(request, response, next) {
  try {
    const page = Math.max(1, parseInt(request.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(request.query.limit, 10) || 10));
    const skip = (page - 1) * limit;

    const filter = buildBookingFilter(request.query);

    // Fetch matching bookings and aggregated status counts in parallel
    const [bookings, total, pendingCount, reviewedCount, confirmedCount, cancelledCount, allCount] =
      await Promise.all([
        Booking.find(filter)
          .select('-receiptTokenHash -duplicateKey')
          .sort({ createdAt: -1 })
          .skip(skip)
          .limit(limit)
          .lean(),
        Booking.countDocuments(filter),
        Booking.countDocuments({ status: 'pending' }),
        Booking.countDocuments({ status: 'reviewed' }),
        Booking.countDocuments({ status: 'confirmed' }),
        Booking.countDocuments({ status: 'cancelled' }),
        Booking.countDocuments({}),
      ]);

    const totalPages = Math.max(1, Math.ceil(total / limit));

    return response.status(200).json({
      bookings: bookings.map(normalizeBooking),
      pagination: {
        page,
        limit,
        total,
        totalPages,
        hasNext: page < totalPages,
        hasPrev: page > 1,
      },
      counts: {
        all: allCount,
        pending: pendingCount,
        reviewed: reviewedCount,
        confirmed: confirmedCount,
        cancelled: cancelledCount,
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Retrieve complete details of a single booking by ID or reference.
 */
export async function getBookingById(request, response, next) {
  try {
    const { id } = request.params;
    const query = buildIdQuery(id);

    const booking = await Booking.findOne(query)
      .select('-receiptTokenHash -duplicateKey')
      .lean();

    if (!booking) {
      return response.status(404).json({
        error: {
          message: `Booking not found for reference: ${id}`,
          code: 'BOOKING_NOT_FOUND',
        },
      });
    }

    return response.status(200).json({
      booking: normalizeBooking(booking),
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Update the status of an existing booking.
 */
export async function updateBookingStatus(request, response, next) {
  try {
    const { id } = request.params;
    const rawStatus = request.body?.status?.trim()?.toLowerCase();

    if (!rawStatus || !BOOKING_STATUSES.includes(rawStatus)) {
      return response.status(400).json({
        error: {
          message: `Invalid booking status "${rawStatus}". Must be one of: ${BOOKING_STATUSES.join(', ')}`,
          code: 'INVALID_STATUS',
        },
      });
    }

    const query = buildIdQuery(id);
    const booking = await Booking.findOne(query);

    if (!booking) {
      return response.status(404).json({
        error: {
          message: `Booking not found for reference: ${id}`,
          code: 'BOOKING_NOT_FOUND',
        },
      });
    }

    const previousStatus = booking.status;
    booking.status = rawStatus;
    booking.statusUpdatedAt = new Date();
    booking.statusUpdatedBy = request.admin?.username || 'admin';

    if (rawStatus === 'confirmed' || rawStatus === 'cancelled') {
      booking.resolvedAt = new Date();
    } else if (rawStatus === 'pending') {
      booking.resolvedAt = null;
    }

    await booking.save();

    await recordAuditEvent({
      request,
      action: 'BOOKING_STATUS_CHANGED',
      resourceType: 'booking',
      resourceId: booking.bookingId || booking._id.toString(),
      summary: `Booking ${booking.bookingId} status changed from "${previousStatus}" to "${rawStatus}".`,
      metadata: {
        fromStatus: previousStatus,
        toStatus: rawStatus,
      },
      success: true,
    });

    return response.status(200).json({
      message: `Booking ${booking.bookingId} status updated from ${previousStatus} to ${rawStatus}.`,
      booking: normalizeBooking(booking.toObject()),
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Update internal admin notes for a booking.
 * Notes are strictly internal and never exposed to customers.
 */
export async function updateBookingNotes(request, response, next) {
  try {
    const { id } = request.params;
    const rawNotes = request.body?.adminNotes;

    if (typeof rawNotes !== 'string') {
      return response.status(400).json({
        error: {
          message: 'Admin notes must be a string.',
          code: 'INVALID_NOTES_FORMAT',
        },
      });
    }

    const adminNotes = sanitizeString(rawNotes, 3000);

    const query = buildIdQuery(id);
    const booking = await Booking.findOne(query);

    if (!booking) {
      return response.status(404).json({
        error: {
          message: `Booking not found for reference: ${id}`,
          code: 'BOOKING_NOT_FOUND',
        },
      });
    }

    booking.adminNotes = adminNotes;
    await booking.save();

    await recordAuditEvent({
      request,
      action: 'BOOKING_NOTES_UPDATED',
      resourceType: 'booking',
      resourceId: booking.bookingId || booking._id.toString(),
      summary: `Internal admin notes updated for booking ${booking.bookingId}.`,
      metadata: { notesUpdated: true },
      success: true,
    });

    return response.status(200).json({
      message: 'Admin notes saved successfully.',
      booking: normalizeBooking(booking.toObject()),
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Export all matching bookings (across pagination, up to 10,000 rows) as CSV or XLSX.
 * Strictly excludes receipt tokens, duplicate keys, internal admin notes, and error codes.
 */
export async function exportBookings(request, response, next) {
  try {
    const format = parseExportFormat(request.query.format);
    if (!format) {
      return response.status(400).json({
        error: {
          message: 'Invalid export format. Supported formats are csv and xlsx.',
          code: 'INVALID_EXPORT_FORMAT',
        },
      });
    }

    const filter = buildBookingFilter(request.query);
    const total = await Booking.countDocuments(filter);

    if (total > MAX_EXPORT_ROWS) {
      return response.status(400).json({
        error: {
          message: `Export limit exceeded (${total.toLocaleString()} matching records). Maximum ${MAX_EXPORT_ROWS.toLocaleString()} records per export. Please narrow your filters.`,
          code: 'EXPORT_LIMIT_EXCEEDED',
        },
      });
    }

    const bookings = await Booking.find(filter)
      .select(
        'bookingId customerName email phone organisation location services serviceNameSnapshot serviceSlug quantity sampleType sampleDescription status estimatedTotal quotationType preferredDate createdAt emailNotificationStatus internalNotificationStatus whatsappNotificationStatus',
      )
      .sort({ createdAt: -1 })
      .lean();

    const rows = bookings.map((raw) => {
      const b = normalizeBooking(raw);
      const servicesSummary = (b.services || [])
        .map((s) => `${s.serviceNameSnapshot || s.serviceSlug || 'Service'} (x${Number(s.quantity) || 1})`)
        .join('; ');
      const totalSampleQuantity = (b.services || []).reduce(
        (sum, s) => sum + (Number(s.quantity) || 1),
        0,
      );

      return {
        bookingId: b.bookingId || '',
        customerName: b.customerName || '',
        email: b.email || '',
        phone: b.phone || '',
        organisation: b.organisation || '',
        location: b.location || '',
        servicesSummary,
        totalSampleQuantity,
        sampleType: b.sampleType || '',
        sampleDescription: b.sampleDescription || '',
        status: b.status || 'pending',
        estimatedTotal: typeof b.estimatedTotal === 'number' ? b.estimatedTotal : 0,
        quotationType: b.quotationType || 'ESTIMATE',
        preferredDate: formatIstDateOnly(b.preferredDate),
        createdAt: formatIstDateTime(b.createdAt),
        emailNotificationStatus: b.emailNotificationStatus || 'not_configured',
        internalNotificationStatus: b.internalNotificationStatus || 'not_configured',
        whatsappNotificationStatus: b.whatsappNotificationStatus || 'not_configured',
      };
    });

    return await deliverExport({
      request,
      response,
      format,
      filenamePrefix: 'biovault-bookings',
      sheetName: 'Bookings',
      columns: BOOKING_EXPORT_COLUMNS,
      rows,
      auditAction: 'BOOKING_EXPORTED',
      auditResourceType: 'booking',
      recordAuditEvent,
    });
  } catch (error) {
    next(error);
  }
}
