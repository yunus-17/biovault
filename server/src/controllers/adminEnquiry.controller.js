import mongoose from 'mongoose';
import Enquiry, { ENQUIRY_STATUSES } from '../models/Enquiry.js';
import { recordAuditEvent } from '../services/audit/auditLogger.js';
import { sanitizeString } from '../utils/sanitize.js';
import {
  deliverExport,
  formatIstDateTime,
  MAX_EXPORT_ROWS,
  parseExportFormat,
} from '../utils/exportGenerator.js';

/**
 * Helper to build an ID query matching either MongoDB _id or human-readable enquiryReference.
 */
function buildEnquiryIdQuery(id) {
  const trimmed = String(id || '').trim();
  if (mongoose.Types.ObjectId.isValid(trimmed)) {
    return { $or: [{ _id: trimmed }, { enquiryReference: trimmed }] };
  }
  return { enquiryReference: trimmed };
}

/**
 * Normalizes an enquiry object/document so legacy records missing status/notes fields
 * consistently present safe backward-compatible defaults.
 */
export function normalizeEnquiry(doc) {
  if (!doc) return doc;
  const obj = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  return {
    ...obj,
    status: obj.status || 'new',
    adminNotes: obj.adminNotes || '',
    readAt: obj.readAt || null,
    resolvedAt: obj.resolvedAt || null,
    statusUpdatedAt: obj.statusUpdatedAt || null,
    statusUpdatedBy: obj.statusUpdatedBy || '',
  };
}

/**
 * Build MongoDB filter query for enquiries list and export.
 */
function buildEnquiryFilter(query = {}) {
  const andConditions = [];

  // Filter by status (with backward-compatible support for legacy unmigrated records under 'new')
  const statusParam = query.status?.trim()?.toLowerCase();
  if (statusParam && statusParam !== 'all' && ENQUIRY_STATUSES.includes(statusParam)) {
    if (statusParam === 'new') {
      andConditions.push({
        $or: [
          { status: 'new' },
          { status: { $exists: false } },
          { status: null },
          { status: '' },
        ],
      });
    } else {
      andConditions.push({ status: statusParam });
    }
  }

  // Search by reference, full name, email, phone, institution, or subject
  const rawSearch = query.search;
  if (rawSearch && typeof rawSearch === 'string' && rawSearch.trim()) {
    const sanitized = rawSearch.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const searchRegex = new RegExp(sanitized, 'i');
    andConditions.push({
      $or: [
        { enquiryReference: searchRegex },
        { fullName: searchRegex },
        { email: searchRegex },
        { phone: searchRegex },
        { institution: searchRegex },
        { subject: searchRegex },
      ],
    });
  }

  // Filter by date range
  const { dateFrom, dateTo } = query;
  if (dateFrom || dateTo) {
    const dateCondition = {};
    if (dateFrom) {
      const parsedFrom = new Date(dateFrom);
      if (!isNaN(parsedFrom.getTime())) {
        dateCondition.$gte = parsedFrom;
      }
    }
    if (dateTo) {
      const parsedTo = new Date(dateTo);
      if (!isNaN(parsedTo.getTime())) {
        parsedTo.setHours(23, 59, 59, 999);
        dateCondition.$lte = parsedTo;
      }
    }
    if (Object.keys(dateCondition).length > 0) {
      andConditions.push({ createdAt: dateCondition });
    }
  }

  return andConditions.length > 0 ? { $and: andConditions } : {};
}

const ENQUIRY_EXPORT_COLUMNS = [
  { header: 'Enquiry Reference', key: 'enquiryReference', minWidth: 18 },
  { header: 'Full Name', key: 'fullName', minWidth: 20 },
  { header: 'Email', key: 'email', minWidth: 26 },
  { header: 'Phone', key: 'phone', minWidth: 16 },
  { header: 'Institution', key: 'institution', minWidth: 22 },
  { header: 'Subject', key: 'subject', minWidth: 26, wrapText: true },
  { header: 'Message', key: 'message', minWidth: 34, maxWidth: 55, wrapText: true },
  { header: 'Status', key: 'status', minWidth: 14 },
  { header: 'Notification Status', key: 'notificationStatus', minWidth: 18 },
  { header: 'Read At (IST)', key: 'readAt', minWidth: 24 },
  { header: 'Resolved At (IST)', key: 'resolvedAt', minWidth: 24 },
  { header: 'Created Date (IST)', key: 'createdAt', minWidth: 24 },
];

/**
 * List all enquiries with pagination, search, status filtering, and date filtering.
 */
export async function listEnquiries(request, response, next) {
  try {
    const page = Math.max(1, parseInt(request.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(request.query.limit, 10) || 10));
    const skip = (page - 1) * limit;

    const filter = buildEnquiryFilter(request.query);

    // Fetch enquiries and status counts in parallel (with legacy-friendly count for 'new')
    const [rawEnquiries, total, newCount, readCount, inProgressCount, resolvedCount, allCount] =
      await Promise.all([
        Enquiry.find(filter)
          .sort({ createdAt: -1 })
          .skip(skip)
          .limit(limit)
          .lean(),
        Enquiry.countDocuments(filter),
        Enquiry.countDocuments({
          $or: [
            { status: 'new' },
            { status: { $exists: false } },
            { status: null },
            { status: '' },
          ],
        }),
        Enquiry.countDocuments({ status: 'read' }),
        Enquiry.countDocuments({ status: 'in_progress' }),
        Enquiry.countDocuments({ status: 'resolved' }),
        Enquiry.countDocuments({}),
      ]);

    const totalPages = Math.max(1, Math.ceil(total / limit));
    const enquiries = rawEnquiries.map(normalizeEnquiry);

    return response.status(200).json({
      enquiries,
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
        new: newCount,
        read: readCount,
        in_progress: inProgressCount,
        resolved: resolvedCount,
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Retrieve complete details of a single enquiry by reference or ID.
 * Automatically marks 'new' enquiries as 'read' upon inspection and records readAt.
 */
export async function getEnquiryById(request, response, next) {
  try {
    const { id } = request.params;
    const query = buildEnquiryIdQuery(id);

    const enquiry = await Enquiry.findOne(query);

    if (!enquiry) {
      return response.status(404).json({
        error: {
          message: `Enquiry not found for reference: ${id}`,
          code: 'ENQUIRY_NOT_FOUND',
        },
      });
    }

    // Auto-mark newly opened enquiry as read (only if 'new' or legacy unmigrated)
    const currentStatus = enquiry.status || 'new';
    if (currentStatus === 'new') {
      enquiry.status = 'read';
      enquiry.readAt = enquiry.readAt || new Date();
      enquiry.statusUpdatedAt = new Date();
      enquiry.statusUpdatedBy = request.admin?.username || 'admin';
      if (enquiry.adminNotes === undefined || enquiry.adminNotes === null) {
        enquiry.adminNotes = '';
      }
      await enquiry.save();
      await recordAuditEvent({
        request,
        action: 'ENQUIRY_AUTO_READ',
        resourceType: 'enquiry',
        resourceId: enquiry.enquiryReference || enquiry._id.toString(),
        summary: `Enquiry ${enquiry.enquiryReference} automatically marked as read upon inspection.`,
        metadata: { fromStatus: 'new', toStatus: 'read' },
        success: true,
      });
    }

    return response.status(200).json({
      enquiry: normalizeEnquiry(enquiry),
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Update enquiry workflow status (new, read, in_progress, resolved).
 */
export async function updateEnquiryStatus(request, response, next) {
  try {
    const { id } = request.params;
    const rawStatus = request.body?.status?.trim()?.toLowerCase();

    if (!rawStatus || !ENQUIRY_STATUSES.includes(rawStatus)) {
      return response.status(400).json({
        error: {
          message: `Invalid enquiry status "${rawStatus}". Must be one of: ${ENQUIRY_STATUSES.join(', ')}`,
          code: 'INVALID_STATUS',
        },
      });
    }

    const query = buildEnquiryIdQuery(id);
    const enquiry = await Enquiry.findOne(query);

    if (!enquiry) {
      return response.status(404).json({
        error: {
          message: `Enquiry not found for reference: ${id}`,
          code: 'ENQUIRY_NOT_FOUND',
        },
      });
    }

    const previousStatus = enquiry.status;
    enquiry.status = rawStatus;
    enquiry.statusUpdatedAt = new Date();
    enquiry.statusUpdatedBy = request.admin?.username || 'admin';

    // Set readAt if transitioning out of 'new'
    if (rawStatus !== 'new' && !enquiry.readAt) {
      enquiry.readAt = new Date();
    }

    // Set resolvedAt when resolved; clear if reopened
    if (rawStatus === 'resolved') {
      enquiry.resolvedAt = new Date();
    } else {
      enquiry.resolvedAt = null;
    }

    await enquiry.save();

    await recordAuditEvent({
      request,
      action: 'ENQUIRY_STATUS_CHANGED',
      resourceType: 'enquiry',
      resourceId: enquiry.enquiryReference || enquiry._id.toString(),
      summary: `Enquiry ${enquiry.enquiryReference} status changed from "${previousStatus}" to "${rawStatus}".`,
      metadata: { fromStatus: previousStatus, toStatus: rawStatus },
      success: true,
    });

    return response.status(200).json({
      message: `Enquiry ${enquiry.enquiryReference} status updated from ${previousStatus} to ${rawStatus}.`,
      enquiry: normalizeEnquiry(enquiry),
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Update internal admin notes for an enquiry.
 */
export async function updateEnquiryNotes(request, response, next) {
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

    const query = buildEnquiryIdQuery(id);
    const enquiry = await Enquiry.findOne(query);

    if (!enquiry) {
      return response.status(404).json({
        error: {
          message: `Enquiry not found for reference: ${id}`,
          code: 'ENQUIRY_NOT_FOUND',
        },
      });
    }

    enquiry.adminNotes = adminNotes;
    await enquiry.save();

    await recordAuditEvent({
      request,
      action: 'ENQUIRY_NOTES_UPDATED',
      resourceType: 'enquiry',
      resourceId: enquiry.enquiryReference || enquiry._id.toString(),
      summary: `Internal admin notes updated for enquiry ${enquiry.enquiryReference}.`,
      metadata: { notesUpdated: true },
      success: true,
    });

    return response.status(200).json({
      message: 'Admin notes saved successfully.',
      enquiry: normalizeEnquiry(enquiry),
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Export all matching enquiries (across pagination, up to 10,000 rows) as CSV or XLSX.
 * Strictly excludes internal admin notes and error codes.
 */
export async function exportEnquiries(request, response, next) {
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

    const filter = buildEnquiryFilter(request.query);
    const total = await Enquiry.countDocuments(filter);

    if (total > MAX_EXPORT_ROWS) {
      return response.status(400).json({
        error: {
          message: `Export limit exceeded (${total.toLocaleString()} matching records). Maximum ${MAX_EXPORT_ROWS.toLocaleString()} records per export. Please narrow your filters.`,
          code: 'EXPORT_LIMIT_EXCEEDED',
        },
      });
    }

    const rawEnquiries = await Enquiry.find(filter)
      .select(
        'enquiryReference fullName email phone institution subject message status notificationStatus readAt resolvedAt createdAt',
      )
      .sort({ createdAt: -1 })
      .lean();

    const rows = rawEnquiries.map((raw) => {
      const e = normalizeEnquiry(raw);
      return {
        enquiryReference: e.enquiryReference || '',
        fullName: e.fullName || '',
        email: e.email || '',
        phone: e.phone || '',
        institution: e.institution || '',
        subject: e.subject || '',
        message: e.message || '',
        status: e.status || 'new',
        notificationStatus: e.notificationStatus || 'not_configured',
        readAt: formatIstDateTime(e.readAt),
        resolvedAt: formatIstDateTime(e.resolvedAt),
        createdAt: formatIstDateTime(e.createdAt),
      };
    });

    return await deliverExport({
      request,
      response,
      format,
      filenamePrefix: 'biovault-enquiries',
      sheetName: 'Enquiries',
      columns: ENQUIRY_EXPORT_COLUMNS,
      rows,
      auditAction: 'ENQUIRY_EXPORTED',
      auditResourceType: 'enquiry',
      recordAuditEvent,
    });
  } catch (error) {
    next(error);
  }
}
