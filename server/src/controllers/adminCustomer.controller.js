import crypto from 'crypto';
import mongoose from 'mongoose';
import AuditLog from '../models/AuditLog.js';
import Booking from '../models/Booking.js';
import EmailOutbox from '../models/EmailOutbox.js';
import Enquiry from '../models/Enquiry.js';
import IdempotencyRecord from '../models/IdempotencyRecord.js';
import { recordAuditEvent } from '../services/audit/auditLogger.js';
import {
  deliverExport,
  formatIstDateTime,
  MAX_EXPORT_ROWS,
  parseExportFormat,
} from '../utils/exportGenerator.js';

/**
 * Compute opaque, deterministic SHA-256 customer identifier from normalized email.
 */
export function getCustomerId(email) {
  if (!email || typeof email !== 'string') return '';
  const normalized = email.trim().toLowerCase();
  return crypto.createHash('sha256').update(normalized).digest('hex');
}

/**
 * Resolve normalized email from an opaque customerId hash.
 */
async function resolveEmailFromCustomerId(customerId) {
  if (!customerId || typeof customerId !== 'string' || customerId.length !== 64) {
    return null;
  }

  // Fast index-backed distinct lookup across bookings and enquiries
  const [bookingEmails, enquiryEmails] = await Promise.all([
    Booking.distinct('email'),
    Enquiry.distinct('email'),
  ]);

  const allEmails = new Set([
    ...bookingEmails.map((e) => (e || '').trim().toLowerCase()),
    ...enquiryEmails.map((e) => (e || '').trim().toLowerCase()),
  ]);
  allEmails.delete('');

  for (const email of allEmails) {
    if (getCustomerId(email) === customerId.toLowerCase()) {
      return email;
    }
  }

  return null;
}

/**
 * Build MongoDB aggregation pipeline to derive the customer directory dynamically.
 */
function buildCustomerAggregationPipeline({ search = '', type = 'all', sortBy = 'latestActivity', sortOrder = 'desc' }) {
  const pipeline = [
    // 1. Project Booking documents into common interaction shape
    {
      $project: {
        source: { $literal: 'booking' },
        email: { $toLower: { $trim: { input: '$email' } } },
        name: '$customerName',
        phone: '$phone',
        institution: { $ifNull: ['$organisation', ''] },
        activityDate: '$createdAt',
        status: '$status',
        totalAmount: { $ifNull: ['$estimatedTotal', 0] },
        isAnonymized: { $eq: ['$isAnonymized', true] },
      },
    },
    // 2. Union with Enquiry documents
    {
      $unionWith: {
        coll: 'enquiries',
        pipeline: [
          {
            $project: {
              source: { $literal: 'enquiry' },
              email: { $toLower: { $trim: { input: '$email' } } },
              name: '$fullName',
              phone: '$phone',
              institution: { $ifNull: ['$institution', ''] },
              activityDate: '$createdAt',
              status: '$status',
              totalAmount: { $literal: 0 },
              isAnonymized: { $eq: ['$isAnonymized', true] },
            },
          },
        ],
      },
    },
    // 3. Filter active customer emails (exclude empty strings & anonymized .invalid profiles)
    {
      $match: {
        email: { $exists: true, $type: 'string', $ne: '', $not: /\.invalid$/i },
        isAnonymized: { $ne: true },
      },
    },
    // 4. Sort interactions descending so newest information is first in arrays
    { $sort: { activityDate: -1 } },
    // 5. Group by normalized email
    {
      $group: {
        _id: '$email',
        email: { $first: '$email' },
        names: { $push: { val: '$name', date: '$activityDate' } },
        phones: { $push: { val: '$phone', date: '$activityDate' } },
        institutions: { $push: { val: '$institution', date: '$activityDate' } },
        totalBookings: {
          $sum: { $cond: [{ $eq: ['$source', 'booking'] }, 1, 0] },
        },
        totalEnquiries: {
          $sum: { $cond: [{ $eq: ['$source', 'enquiry'] }, 1, 0] },
        },
        firstActivity: { $min: '$activityDate' },
        latestActivity: { $max: '$activityDate' },
      },
    },
    // 6. Project primary fields using most recent non-empty values
    {
      $project: {
        email: 1,
        totalBookings: 1,
        totalEnquiries: 1,
        firstActivity: 1,
        latestActivity: 1,
        totalInteractions: { $add: ['$totalBookings', '$totalEnquiries'] },
        name: {
          $let: {
            vars: {
              validNames: {
                $filter: {
                  input: '$names',
                  as: 'item',
                  cond: {
                    $and: [
                      { $ne: ['$$item.val', null] },
                      { $ne: [{ $trim: { input: { $ifNull: ['$$item.val', ''] } } }, ''] },
                    ],
                  },
                },
              },
            },
            in: { $ifNull: [{ $arrayElemAt: ['$$validNames.val', 0] }, 'Anonymous Customer'] },
          },
        },
        phone: {
          $let: {
            vars: {
              validPhones: {
                $filter: {
                  input: '$phones',
                  as: 'item',
                  cond: {
                    $and: [
                      { $ne: ['$$item.val', null] },
                      { $ne: [{ $trim: { input: { $ifNull: ['$$item.val', ''] } } }, ''] },
                    ],
                  },
                },
              },
            },
            in: { $ifNull: [{ $arrayElemAt: ['$$validPhones.val', 0] }, '—'] },
          },
        },
        institution: {
          $let: {
            vars: {
              validInst: {
                $filter: {
                  input: '$institutions',
                  as: 'item',
                  cond: {
                    $and: [
                      { $ne: ['$$item.val', null] },
                      { $ne: [{ $trim: { input: { $ifNull: ['$$item.val', ''] } } }, ''] },
                    ],
                  },
                },
              },
            },
            in: { $ifNull: [{ $arrayElemAt: ['$$validInst.val', 0] }, '—'] },
          },
        },
      },
    },
  ];

  // 7. Optional text search across name, email, phone, and institution
  if (search && search.trim()) {
    const escaped = search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escaped, 'i');
    pipeline.push({
      $match: {
        $or: [
          { name: { $regex: regex } },
          { email: { $regex: regex } },
          { phone: { $regex: regex } },
          { institution: { $regex: regex } },
        ],
      },
    });
  }

  // 8. Relationship filter
  if (type === 'bookings_only') {
    pipeline.push({ $match: { totalBookings: { $gt: 0 }, totalEnquiries: 0 } });
  } else if (type === 'enquiries_only') {
    pipeline.push({ $match: { totalEnquiries: { $gt: 0 }, totalBookings: 0 } });
  } else if (type === 'both') {
    pipeline.push({ $match: { totalBookings: { $gt: 0 }, totalEnquiries: { $gt: 0 } } });
  }

  // 9. Sorting stage
  const sortDirection = sortOrder === 'asc' ? 1 : -1;
  const sortStage = {};
  if (sortBy === 'name') {
    sortStage.name = sortDirection;
    sortStage.latestActivity = -1;
  } else if (sortBy === 'totalBookings') {
    sortStage.totalBookings = sortDirection;
    sortStage.latestActivity = -1;
  } else if (sortBy === 'totalEnquiries') {
    sortStage.totalEnquiries = sortDirection;
    sortStage.latestActivity = -1;
  } else {
    // default: latestActivity
    sortStage.latestActivity = sortDirection;
  }
  pipeline.push({ $sort: sortStage });

  return pipeline;
}

/**
 * GET /api/admin/customers
 * Paginated customer directory with search, filtering, and summary metrics.
 */
export async function getAdminCustomers(req, res) {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 15));
    const skip = (page - 1) * limit;
    const search = req.query.search || '';
    const type = req.query.type || 'all';
    const sortBy = req.query.sortBy || 'latestActivity';
    const sortOrder = req.query.sortOrder || 'desc';

    // 1. Run global metrics pipeline (independent of active pagination or search)
    const metricsPipeline = buildCustomerAggregationPipeline({ search: '', type: 'all' });
    metricsPipeline.push({
      $group: {
        _id: null,
        totalCustomers: { $sum: 1 },
        withBookings: { $sum: { $cond: [{ $gt: ['$totalBookings', 0] }, 1, 0] } },
        withEnquiries: { $sum: { $cond: [{ $gt: ['$totalEnquiries', 0] }, 1, 0] } },
        withBoth: {
          $sum: {
            $cond: [
              { $and: [{ $gt: ['$totalBookings', 0] }, { $gt: ['$totalEnquiries', 0] }] },
              1,
              0,
            ],
          },
        },
      },
    });

    // 2. Run paginated query pipeline
    const queryPipeline = buildCustomerAggregationPipeline({ search, type, sortBy, sortOrder });
    queryPipeline.push({
      $facet: {
        paginatedResults: [{ $skip: skip }, { $limit: limit }],
        totalCount: [{ $count: 'count' }],
      },
    });

    const [metricsResult, queryResult] = await Promise.all([
      Booking.aggregate(metricsPipeline),
      Booking.aggregate(queryPipeline),
    ]);

    const metrics = metricsResult[0] || {
      totalCustomers: 0,
      withBookings: 0,
      withEnquiries: 0,
      withBoth: 0,
    };
    delete metrics._id;

    const facet = queryResult[0] || { paginatedResults: [], totalCount: [] };
    const rawCustomers = facet.paginatedResults || [];
    const totalMatching = facet.totalCount[0]?.count || 0;
    const totalPages = Math.ceil(totalMatching / limit) || 1;

    // Attach opaque customer identifier (SHA-256 hash) to each customer
    const customers = rawCustomers.map((c) => ({
      id: getCustomerId(c.email),
      email: c.email,
      name: c.name,
      phone: c.phone,
      institution: c.institution,
      totalBookings: c.totalBookings,
      totalEnquiries: c.totalEnquiries,
      totalInteractions: c.totalInteractions,
      firstActivity: c.firstActivity,
      latestActivity: c.latestActivity,
    }));

    return res.status(200).json({
      success: true,
      customers,
      pagination: {
        page,
        limit,
        totalCustomers: totalMatching,
        totalPages,
      },
      metrics,
    });
  } catch (error) {
    console.error('Error fetching admin customers:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to retrieve customer records.',
    });
  }
}

const CUSTOMER_EXPORT_COLUMNS = [
  { header: 'Customer Name', key: 'name', minWidth: 22 },
  { header: 'Email', key: 'email', minWidth: 28 },
  { header: 'Phone', key: 'phone', minWidth: 16 },
  { header: 'Institution', key: 'institution', minWidth: 24 },
  { header: 'Total Bookings', key: 'totalBookings', minWidth: 16, isNumber: true, numFmt: '#,##0' },
  { header: 'Total Enquiries', key: 'totalEnquiries', minWidth: 16, isNumber: true, numFmt: '#,##0' },
  { header: 'Total Interactions', key: 'totalInteractions', minWidth: 18, isNumber: true, numFmt: '#,##0' },
  { header: 'First Activity (IST)', key: 'firstActivity', minWidth: 24 },
  { header: 'Latest Activity (IST)', key: 'latestActivity', minWidth: 24 },
];

/**
 * GET /api/admin/customers/export
 * Export all matching dynamically aggregated customers (up to 10,000 rows) as CSV or XLSX.
 */
export async function exportAdminCustomers(req, res) {
  try {
    const format = parseExportFormat(req.query.format);
    if (!format) {
      return res.status(400).json({
        error: {
          message: 'Invalid export format. Supported formats are csv and xlsx.',
          code: 'INVALID_EXPORT_FORMAT',
        },
      });
    }

    const search = req.query.search || '';
    const type = req.query.type || 'all';
    const sortBy = req.query.sortBy || 'latestActivity';
    const sortOrder = req.query.sortOrder || 'desc';

    const pipeline = buildCustomerAggregationPipeline({ search, type, sortBy, sortOrder });
    pipeline.push({ $limit: MAX_EXPORT_ROWS + 1 });

    const rawCustomers = await Booking.aggregate(pipeline);

    if (rawCustomers.length > MAX_EXPORT_ROWS) {
      return res.status(400).json({
        error: {
          message: `Export limit exceeded (more than ${MAX_EXPORT_ROWS.toLocaleString()} matching records). Maximum ${MAX_EXPORT_ROWS.toLocaleString()} records per export. Please narrow your filters.`,
          code: 'EXPORT_LIMIT_EXCEEDED',
        },
      });
    }

    const rows = rawCustomers.map((c) => ({
      name: c.name || 'Anonymous Customer',
      email: c.email || '',
      phone: c.phone && c.phone !== '—' ? c.phone : '',
      institution: c.institution && c.institution !== '—' ? c.institution : '',
      totalBookings: Number(c.totalBookings) || 0,
      totalEnquiries: Number(c.totalEnquiries) || 0,
      totalInteractions: Number(c.totalInteractions) || 0,
      firstActivity: formatIstDateTime(c.firstActivity),
      latestActivity: formatIstDateTime(c.latestActivity),
    }));

    return await deliverExport({
      request: req,
      response: res,
      format,
      filenamePrefix: 'biovault-customers',
      sheetName: 'Customers',
      columns: CUSTOMER_EXPORT_COLUMNS,
      rows,
      auditAction: 'CUSTOMER_EXPORTED',
      auditResourceType: 'customer',
      recordAuditEvent,
    });
  } catch (error) {
    console.error('Error exporting admin customers:', error);
    return res.status(500).json({
      error: {
        message: 'Failed to export customer records.',
        code: 'EXPORT_FAILED',
      },
    });
  }
}

/**
 * GET /api/admin/customers/:customerId
 * Customer detail dossier by opaque SHA-256 customer identifier.
 */
export async function getAdminCustomerById(req, res) {
  try {
    const { customerId } = req.params;
    if (!customerId || customerId.length !== 64) {
      return res.status(400).json({
        success: false,
        message: 'Invalid customer identifier.',
      });
    }

    const email = await resolveEmailFromCustomerId(customerId);
    if (!email || /\.invalid$/i.test(email)) {
      return res.status(404).json({
        success: false,
        message: 'Customer not found.',
      });
    }

    const emailPattern = new RegExp(`^\\s*${escapeRegExp(email)}\\s*$`, 'i');

    // Fetch all non-anonymized bookings for this customer (strictly omitting receiptTokenHash & duplicateKey)
    const bookings = await Booking.find({ email: emailPattern, isAnonymized: { $ne: true } })
      .select('-receiptTokenHash -duplicateKey')
      .sort({ createdAt: -1 })
      .lean();

    // Fetch all non-anonymized enquiries for this customer
    const enquiries = await Enquiry.find({ email: emailPattern, isAnonymized: { $ne: true } })
      .sort({ createdAt: -1 })
      .lean();

    if (bookings.length === 0 && enquiries.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Customer not found.',
      });
    }

    // Derive latest customer attributes across interactions
    const allInteractions = [
      ...bookings.map((b) => ({
        source: 'booking',
        name: b.customerName,
        phone: b.phone,
        institution: b.organisation,
        location: b.location,
        date: b.createdAt,
      })),
      ...enquiries.map((e) => ({
        source: 'enquiry',
        name: e.fullName,
        phone: e.phone,
        institution: e.institution,
        location: '',
        date: e.createdAt,
      })),
    ].sort((a, b) => new Date(b.date) - new Date(a.date));

    const latestName = allInteractions.find((i) => i.name && i.name.trim())?.name || 'Anonymous Customer';
    const latestPhone = allInteractions.find((i) => i.phone && i.phone.trim())?.phone || '—';
    const latestInst = allInteractions.find((i) => i.institution && i.institution.trim())?.institution || '—';
    const latestLoc = allInteractions.find((i) => i.location && i.location.trim())?.location || '—';

    const timestamps = allInteractions.map((i) => new Date(i.date).getTime()).filter(Boolean);
    const firstActivity = timestamps.length > 0 ? new Date(Math.min(...timestamps)) : null;
    const latestActivity = timestamps.length > 0 ? new Date(Math.max(...timestamps)) : null;

    // Calculate total spend estimate across bookings
    const totalSpendEstimate = bookings.reduce((sum, b) => sum + (b.estimatedTotal || 0), 0);

    const customer = {
      id: customerId,
      email,
      name: latestName,
      phone: latestPhone,
      institution: latestInst,
      location: latestLoc,
      totalBookings: bookings.length,
      totalEnquiries: enquiries.length,
      totalInteractions: bookings.length + enquiries.length,
      totalSpendEstimate,
      firstActivity,
      latestActivity,
    };

    return res.status(200).json({
      success: true,
      customer,
      bookings,
      enquiries,
    });
  } catch (error) {
    console.error('Error fetching customer detail:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to retrieve customer details.',
    });
  }
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Factory creating customer deletion handler with injectable persistence hooks
 * for isolated testing while keeping real Booking/Enquiry safety checks authoritative.
 */
export function createAdminCustomerDeleteHandler({
  resolveEmail = resolveEmailFromCustomerId,
  countRelated = async (email) => {
    const pattern = new RegExp(`^\\s*${escapeRegExp(email)}\\s*$`, 'i');
    const [bookings, enquiries] = await Promise.all([
      Booking.countDocuments({ email: pattern }),
      Enquiry.countDocuments({ email: pattern }),
    ]);
    return { bookings, enquiries };
  },
  removeCustomer = async () => ({ deleted: false }),
  writeAudit = recordAuditEvent,
} = {}) {
  return async function deleteAdminCustomerHandler(req, res) {
    try {
      const { customerId } = req.params;
      if (!customerId || !/^[a-f0-9]{64}$/i.test(customerId)) {
        return res.status(400).json({
          success: false,
          error: {
            code: 'INVALID_CUSTOMER_ID',
            message: 'Invalid customer identifier format.',
          },
          message: 'Invalid customer identifier format.',
        });
      }

      const email = await resolveEmail(customerId);
      if (!email) {
        return res.status(404).json({
          success: false,
          error: {
            code: 'CUSTOMER_NOT_FOUND',
            message: 'Customer record not found.',
          },
          message: 'Customer record not found.',
        });
      }

      const related = await countRelated(email, customerId);
      const bookingCount = Number(related?.bookings) || 0;
      const enquiryCount = Number(related?.enquiries) || 0;

      if (bookingCount > 0 || enquiryCount > 0) {
        const blockMessage = `Cannot delete this customer because they have ${bookingCount} associated booking(s) and ${enquiryCount} associated enquiry record(s). Historical bookings, enquiries, and audit records are protected and cannot be cascade-deleted.`;

        await writeAudit({
          request: req,
          action: 'CUSTOMER_DELETE_BLOCKED',
          resourceType: 'customer',
          resourceId: customerId,
          summary: `Blocked deletion of customer "${email}" due to existing bookings (${bookingCount}) or enquiries (${enquiryCount}).`,
          metadata: { bookingCount, enquiryCount },
          success: false,
        });

        return res.status(409).json({
          success: false,
          error: {
            code: 'CUSTOMER_HAS_RELATED_RECORDS',
            message: blockMessage,
          },
          message: blockMessage,
          dependencies: {
            bookings: bookingCount,
            enquiries: enquiryCount,
          },
        });
      }

      const removed = await removeCustomer(email, customerId);
      if (!removed?.deleted) {
        return res.status(404).json({
          success: false,
          error: {
            code: 'CUSTOMER_NOT_FOUND',
            message: 'Customer record no longer exists.',
          },
          message: 'Customer record no longer exists.',
        });
      }

      await writeAudit({
        request: req,
        action: 'CUSTOMER_DELETED',
        resourceType: 'customer',
        resourceId: customerId,
        summary: `Customer profile "${email}" permanently deleted (0 bookings, 0 enquiries).`,
        metadata: { email },
        success: true,
      });

      return res.status(200).json({
        success: true,
        deletedCustomerId: customerId,
        message: 'Customer record deleted successfully.',
      });
    } catch (error) {
      console.error('Error deleting admin customer:', error);
      return res.status(500).json({
        success: false,
        error: {
          code: 'CUSTOMER_DELETE_ERROR',
          message: 'Failed to delete customer record.',
        },
        message: 'Failed to delete customer record.',
      });
    }
  };
}

/**
 * DELETE /api/admin/customers/:customerId
 * Permanently delete a customer ONLY when zero related bookings/enquiries exist.
 */
export const deleteAdminCustomer = createAdminCustomerDeleteHandler();

function buildAnonymizedReference(customerId) {
  return `anon-${String(customerId || '').toLowerCase().slice(0, 16)}`;
}

function buildAnonymizedEmail(customerId) {
  return `${buildAnonymizedReference(customerId)}@anonymized.invalid`;
}

async function runWithTransactionIfSupported(work) {
  const session = await mongoose.startSession();
  try {
    return await session.withTransaction(async () => work(session));
  } catch (err) {
    // Allow isolated non-replica-set local runs ONLY on code 20 ("Transaction numbers are only allowed on a replica set member or mongos")
    if (err?.code === 20 || /Transaction numbers are only allowed/i.test(err?.message || '')) {
      return work(null);
    }
    throw err;
  } finally {
    await session.endSession();
  }
}

/**
 * Factory creating the superadmin customer PII anonymization handler.
 * Supports dependency injection for deterministic transaction rollback testing.
 */
export function createAdminCustomerAnonymizeHandler({
  resolveEmail = resolveEmailFromCustomerId,
  runTransaction = runWithTransactionIfSupported,
  afterDbUpdates = null,
} = {}) {
  return async function anonymizeAdminCustomerHandler(req, res) {
    try {
      const { customerId } = req.params;
      if (!customerId || !/^[a-f0-9]{64}$/i.test(customerId)) {
        return res.status(400).json({
          success: false,
          error: {
            code: 'INVALID_CUSTOMER_ID',
            message: 'Invalid customer identifier format.',
          },
          message: 'Invalid customer identifier format.',
        });
      }

      const normalizedCustomerId = customerId.toLowerCase();
      const anonRef = buildAnonymizedReference(normalizedCustomerId);
      const anonymizedEmail = buildAnonymizedEmail(normalizedCustomerId);

      // Idempotent guard against repeated anonymization calls (check deterministic .invalid email first without storing original PII)
      const [alreadyAnonBookingCount, alreadyAnonEnquiryCount] = await Promise.all([
        Booking.countDocuments({ email: anonymizedEmail, isAnonymized: true }),
        Enquiry.countDocuments({ email: anonymizedEmail, isAnonymized: true }),
      ]);

      const resolvedEmail = await resolveEmail(normalizedCustomerId);

      if (
        (alreadyAnonBookingCount > 0 || alreadyAnonEnquiryCount > 0) &&
        (!resolvedEmail || /\.invalid$/i.test(resolvedEmail))
      ) {
        return res.status(200).json({
          success: true,
          alreadyAnonymized: true,
          anonymizedReference: anonRef,
          affectedBookings: 0,
          affectedEnquiries: 0,
          message: 'Customer personal information is already anonymized.',
        });
      }

      if (!resolvedEmail) {
        return res.status(404).json({
          success: false,
          error: {
            code: 'CUSTOMER_NOT_FOUND',
            message: 'Customer record not found.',
          },
          message: 'Customer record not found.',
        });
      }

      if (/\.invalid$/i.test(resolvedEmail)) {
        return res.status(200).json({
          success: true,
          alreadyAnonymized: true,
          anonymizedReference: anonRef,
          affectedBookings: 0,
          affectedEnquiries: 0,
          message: 'Customer personal information is already anonymized.',
        });
      }

      const emailPattern = new RegExp(`^\\s*${escapeRegExp(resolvedEmail)}\\s*$`, 'i');
      const now = new Date();

      const outcome = await runTransaction(async (session) => {
        const sessionOpt = session ? { session } : {};

        const matchedBookings = await Booking.find({
          email: emailPattern,
          isAnonymized: { $ne: true },
        })
          .select('_id bookingId')
          .session(session || null)
          .lean();

        const matchedEnquiries = await Enquiry.find({
          email: emailPattern,
          isAnonymized: { $ne: true },
        })
          .select('_id enquiryReference')
          .session(session || null)
          .lean();

        if (matchedBookings.length === 0 && matchedEnquiries.length === 0) {
          return {
            alreadyAnonymized: true,
            affectedBookings: 0,
            affectedEnquiries: 0,
          };
        }

        const bookingIds = matchedBookings.map((b) => b.bookingId).filter(Boolean);
        const bookingObjectIds = matchedBookings.map((b) => b._id);

        const bookingUpdateRes =
          matchedBookings.length > 0
            ? await Booking.updateMany(
                { _id: { $in: bookingObjectIds }, isAnonymized: { $ne: true } },
                {
                  $set: {
                    customerName: 'Anonymized Customer',
                    email: anonymizedEmail,
                    phone: 'REDACTED',
                    organisation: '',
                    location: '',
                    emailConsent: false,
                    whatsappConsent: false,
                    isAnonymized: true,
                    anonymizedAt: now,
                  },
                },
                sessionOpt,
              )
            : { modifiedCount: 0 };

        const enquiryUpdateRes =
          matchedEnquiries.length > 0
            ? await Enquiry.updateMany(
                { _id: { $in: matchedEnquiries.map((e) => e._id) }, isAnonymized: { $ne: true } },
                {
                  $set: {
                    fullName: 'Anonymized Customer',
                    email: anonymizedEmail,
                    phone: 'REDACTED',
                    institution: '',
                    isAnonymized: true,
                    anonymizedAt: now,
                  },
                },
                sessionOpt,
              )
            : { modifiedCount: 0 };

        if (bookingIds.length > 0) {
          await IdempotencyRecord.updateMany(
            { bookingId: { $in: bookingIds }, responsePayload: { $ne: null } },
            {
              $set: {
                'responsePayload.customerName': 'Anonymized Customer',
                'responsePayload.location': null,
              },
            },
            sessionOpt,
          );

          await EmailOutbox.updateMany(
            {
              entityType: 'Booking',
              entityId: { $in: bookingObjectIds },
              recipientRole: 'customer',
              status: { $in: ['pending', 'retry'] },
            },
            {
              $set: {
                status: 'cancelled',
                lastErrorCode: 'CUSTOMER_ANONYMIZED',
                lastErrorMessage: 'Pending customer notification cancelled on PII anonymization.',
              },
            },
            sessionOpt,
          );
        }

        if (typeof afterDbUpdates === 'function') {
          await afterDbUpdates({ session, anonymizedEmail, anonRef });
        }

        const affectedBookings = bookingUpdateRes.modifiedCount || 0;
        const affectedEnquiries = enquiryUpdateRes.modifiedCount || 0;

        // AuditLog contains zero original email, phone, name, or institution PII
        await recordAuditEvent({
          request: req,
          action: 'CUSTOMER_ANONYMIZED',
          resourceType: 'customer',
          resourceId: normalizedCustomerId,
          summary: `Superadmin anonymized customer reference "${anonRef}" (${affectedBookings} booking(s), ${affectedEnquiries} enquiry(ies)).`,
          metadata: {
            anonymizedReference: anonRef,
            affectedBookings,
            affectedEnquiries,
          },
          success: true,
          session,
          throwOnError: true,
        });

        return {
          alreadyAnonymized: false,
          affectedBookings,
          affectedEnquiries,
        };
      });

      return res.status(200).json({
        success: true,
        alreadyAnonymized: Boolean(outcome.alreadyAnonymized),
        anonymizedReference: anonRef,
        affectedBookings: outcome.affectedBookings,
        affectedEnquiries: outcome.affectedEnquiries,
        message: outcome.alreadyAnonymized
          ? 'Customer personal information is already anonymized.'
          : `Customer personal information anonymized across ${outcome.affectedBookings} booking(s) and ${outcome.affectedEnquiries} enquiry(ies).`,
      });
    } catch (error) {
      // Never log or reflect original email/phone PII in error output
      console.error('Error anonymizing admin customer:', error?.code || error?.name || 'ANONYMIZATION_ERROR');
      return res.status(500).json({
        success: false,
        error: {
          code: 'CUSTOMER_ANONYMIZATION_FAILED',
          message: 'Failed to anonymize customer records. No partial changes were committed.',
        },
        message: 'Failed to anonymize customer records. No partial changes were committed.',
      });
    }
  };
}

/**
 * POST /api/admin/customers/:customerId/anonymize
 * Superadmin PII anonymization across customer Booking & Enquiry history inside an atomic transaction.
 */
export const anonymizeAdminCustomer = createAdminCustomerAnonymizeHandler();
