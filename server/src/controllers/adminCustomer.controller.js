import crypto from 'crypto';
import Booking from '../models/Booking.js';
import Enquiry from '../models/Enquiry.js';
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
            },
          },
        ],
      },
    },
    // 3. Filter valid emails (must be non-empty string)
    {
      $match: {
        email: { $exists: true, $type: 'string', $ne: '' },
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
    if (!email) {
      return res.status(404).json({
        success: false,
        message: 'Customer not found.',
      });
    }

    // Fetch all bookings for this customer (strictly omitting receiptTokenHash & duplicateKey)
    const bookings = await Booking.find({ email })
      .select('-receiptTokenHash -duplicateKey')
      .sort({ createdAt: -1 })
      .lean();

    // Fetch all enquiries for this customer
    const enquiries = await Enquiry.find({ email })
      .sort({ createdAt: -1 })
      .lean();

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
