import AuditLog from '../models/AuditLog.js';
import Booking from '../models/Booking.js';
import Enquiry from '../models/Enquiry.js';
import GalleryItem from '../models/GalleryItem.js';
import Service from '../models/Service.js';

const DASHBOARD_TIMEZONE = 'Asia/Kolkata';
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const VALID_RANGES = ['7d', '30d', '90d', 'all'];

/**
 * Compute Asia/Kolkata date range boundaries without midnight off-by-one errors.
 */
function resolveRangeConfig(rawRange) {
  const range = VALID_RANGES.includes(rawRange) ? rawRange : '30d';
  const now = new Date();
  const istNow = new Date(now.getTime() + IST_OFFSET_MS);
  const todayStartUtcMs =
    Date.UTC(istNow.getUTCFullYear(), istNow.getUTCMonth(), istNow.getUTCDate()) - IST_OFFSET_MS;

  if (range === '7d') {
    return {
      range,
      granularity: 'daily',
      startDate: new Date(todayStartUtcMs - 6 * DAY_MS),
      endDate: now,
      bucketCount: 7,
    };
  }
  if (range === '30d') {
    return {
      range,
      granularity: 'daily',
      startDate: new Date(todayStartUtcMs - 29 * DAY_MS),
      endDate: now,
      bucketCount: 30,
    };
  }
  if (range === '90d') {
    return {
      range,
      granularity: 'weekly',
      startDate: new Date(todayStartUtcMs - 89 * DAY_MS),
      endDate: now,
      bucketCount: 13,
    };
  }
  return {
    range: 'all',
    granularity: 'monthly',
    startDate: null,
    endDate: now,
    bucketCount: null,
  };
}

/**
 * Format a UTC Date into an Asia/Kolkata YYYY-MM-DD key.
 */
function toIstDateKey(date) {
  const ist = new Date(date.getTime() + IST_OFFSET_MS);
  const y = ist.getUTCFullYear();
  const m = String(ist.getUTCMonth() + 1).padStart(2, '0');
  const d = String(ist.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Fill missing daily/weekly time-series buckets with 0 so charts are continuous.
 */
function fillTimeSeriesBuckets(rawBuckets, { granularity, startDate, endDate }) {
  const map = new Map();
  for (const b of rawBuckets || []) {
    if (b._id) map.set(b._id, b.count || 0);
  }

  if (granularity === 'daily' && startDate) {
    const result = [];
    let cursorMs = startDate.getTime();
    const endMs = endDate.getTime();
    while (cursorMs <= endMs) {
      const key = toIstDateKey(new Date(cursorMs));
      result.push({ date: key, count: map.get(key) || 0 });
      cursorMs += DAY_MS;
    }
    return result;
  }

  if (granularity === 'weekly' && startDate) {
    // Align cursor to Monday of startDate's IST week
    const startIst = new Date(startDate.getTime() + IST_OFFSET_MS);
    const dayOfWeek = startIst.getUTCDay(); // 0=Sun, 1=Mon
    const diffToMon = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    let cursorMs =
      Date.UTC(startIst.getUTCFullYear(), startIst.getUTCMonth(), startIst.getUTCDate() + diffToMon) -
      IST_OFFSET_MS;
    const endMs = endDate.getTime();
    const result = [];
    while (cursorMs <= endMs) {
      const key = toIstDateKey(new Date(cursorMs));
      result.push({ date: key, count: map.get(key) || 0 });
      cursorMs += 7 * DAY_MS;
    }
    return result;
  }

  // Monthly ('all'): return sorted chronological buckets from data
  return (rawBuckets || [])
    .filter((b) => Boolean(b._id))
    .sort((a, b) => a._id.localeCompare(b._id))
    .map((b) => ({ date: b._id, count: b.count || 0 }));
}

/**
 * Build MongoDB date bucket expression for daily, weekly, or monthly granularity in Asia/Kolkata.
 */
function buildBucketGroupExpression(fieldRef, granularity) {
  if (granularity === 'weekly') {
    return {
      $dateToString: {
        format: '%Y-%m-%d',
        timezone: DASHBOARD_TIMEZONE,
        date: {
          $dateTrunc: {
            date: fieldRef,
            unit: 'week',
            startOfWeek: 'monday',
            timezone: DASHBOARD_TIMEZONE,
          },
        },
      },
    };
  }
  if (granularity === 'monthly') {
    return {
      $dateToString: {
        format: '%Y-%m',
        timezone: DASHBOARD_TIMEZONE,
        date: fieldRef,
      },
    };
  }
  return {
    $dateToString: {
      format: '%Y-%m-%d',
      timezone: DASHBOARD_TIMEZONE,
      date: fieldRef,
    },
  };
}

/**
 * GET /api/admin/dashboard/overview?range=7d|30d|90d|all
 * Returns owner-focused Business Overview KPIs, charts, catalogue snapshots,
 * attention-required alerts, and recent business activity.
 */
export async function getAdminDashboardOverview(request, response, next) {
  try {
    const config = resolveRangeConfig(request.query.range);
    const { range, granularity, startDate, endDate } = config;
    const dateMatch = startDate ? { createdAt: { $gte: startDate, $lte: endDate } } : {};

    const bookingBucketExpr = buildBucketGroupExpression('$createdAt', granularity);
    const enquiryBucketExpr = buildBucketGroupExpression('$createdAt', granularity);
    const customerBucketExpr = buildBucketGroupExpression('$firstActivity', granularity);

    const [
      bookingFacetRaw,
      enquiryFacetRaw,
      customerFacetRaw,
      serviceCountsRaw,
      galleryCountsRaw,
      latestGalleryItems,
      attentionPendingBookings,
      attentionUnreadEnquiries,
      attentionFailedBookingNotifs,
      attentionFailedEnquiryNotifs,
      recentBookings,
      recentEnquiries,
      recentAuditLogs,
    ] = await Promise.all([
      // 1. Booking aggregation ($facet: totals, statuses, timeSeries, normalized service demand)
      Booking.aggregate([
        { $match: dateMatch },
        {
          $facet: {
            total: [{ $count: 'count' }],
            statusCounts: [{ $group: { _id: '$status', count: { $sum: 1 } } }],
            timeSeries: [
              { $group: { _id: bookingBucketExpr, count: { $sum: 1 } } },
              { $sort: { _id: 1 } },
            ],
            topServices: [
              {
                $project: {
                  normalizedItems: {
                    $cond: [
                      { $gt: [{ $size: { $ifNull: ['$services', []] } }, 0] },
                      '$services',
                      [
                        {
                          serviceSlug: { $ifNull: ['$serviceSlug', 'unspecified'] },
                          serviceNameSnapshot: {
                            $ifNull: ['$serviceNameSnapshot', 'Unspecified Service'],
                          },
                          quantity: { $ifNull: ['$quantity', 1] },
                        },
                      ],
                    ],
                  },
                },
              },
              { $unwind: '$normalizedItems' },
              {
                $project: {
                  bookingId: '$_id',
                  slug: {
                    $toLower: {
                      $trim: {
                        input: {
                          $ifNull: [
                            '$normalizedItems.serviceSlug',
                            { $ifNull: ['$normalizedItems.serviceNameSnapshot', 'unspecified'] },
                          ],
                        },
                      },
                    },
                  },
                  name: {
                    $trim: {
                      input: {
                        $ifNull: [
                          '$normalizedItems.serviceNameSnapshot',
                          { $ifNull: ['$normalizedItems.serviceSlug', 'Unspecified Service'] },
                        ],
                      },
                    },
                  },
                  qty: { $max: [1, { $ifNull: ['$normalizedItems.quantity', 1] }] },
                },
              },
              // Deduplicate within the same booking so each booking-service pair is counted once
              {
                $group: {
                  _id: { bookingId: '$bookingId', slug: '$slug' },
                  name: { $first: '$name' },
                  qty: { $sum: '$qty' },
                },
              },
              {
                $group: {
                  _id: '$_id.slug',
                  name: { $first: '$name' },
                  bookingCount: { $sum: 1 },
                  totalQuantity: { $sum: '$qty' },
                },
              },
              { $sort: { bookingCount: -1, totalQuantity: -1, name: 1 } },
              { $limit: 8 },
            ],
          },
        },
      ]),

      // 2. Enquiry aggregation ($facet: totals, legacy-safe statusCounts, timeSeries)
      Enquiry.aggregate([
        { $match: dateMatch },
        {
          $facet: {
            total: [{ $count: 'count' }],
            statusCounts: [
              {
                $project: {
                  normalizedStatus: {
                    $cond: [
                      {
                        $or: [
                          { $eq: ['$status', null] },
                          { $eq: ['$status', ''] },
                          { $not: ['$status'] },
                        ],
                      },
                      'new',
                      '$status',
                    ],
                  },
                },
              },
              { $group: { _id: '$normalizedStatus', count: { $sum: 1 } } },
            ],
            timeSeries: [
              { $group: { _id: enquiryBucketExpr, count: { $sum: 1 } } },
              { $sort: { _id: 1 } },
            ],
          },
        },
      ]),

      // 3. Customer analytics (reuses G6 normalized email identity across bookings + enquiries)
      Booking.aggregate([
        {
          $project: {
            email: { $toLower: { $trim: { input: { $ifNull: ['$email', ''] } } } },
            activityDate: '$createdAt',
          },
        },
        {
          $unionWith: {
            coll: 'enquiries',
            pipeline: [
              {
                $project: {
                  email: { $toLower: { $trim: { input: { $ifNull: ['$email', ''] } } } },
                  activityDate: '$createdAt',
                },
              },
            ],
          },
        },
        { $match: { email: { $type: 'string', $ne: '' } } },
        {
          $group: {
            _id: '$email',
            firstActivity: { $min: '$activityDate' },
            latestActivity: { $max: '$activityDate' },
            totalInteractions: { $sum: 1 },
            inRangeInteractions: {
              $sum: startDate
                ? {
                    $cond: [
                      {
                        $and: [
                          { $gte: ['$activityDate', startDate] },
                          { $lte: ['$activityDate', endDate] },
                        ],
                      },
                      1,
                      0,
                    ],
                  }
                : 1,
            },
          },
        },
        { $match: { inRangeInteractions: { $gt: 0 } } },
        {
          $facet: {
            summary: [
              {
                $group: {
                  _id: null,
                  uniqueCustomers: { $sum: 1 },
                  newCustomers: {
                    $sum: startDate
                      ? { $cond: [{ $gte: ['$firstActivity', startDate] }, 1, 0] }
                      : { $cond: [{ $eq: ['$totalInteractions', 1] }, 1, 0] },
                  },
                  returningCustomers: {
                    $sum: startDate
                      ? { $cond: [{ $lt: ['$firstActivity', startDate] }, 1, 0] }
                      : { $cond: [{ $gt: ['$totalInteractions', 1] }, 1, 0] },
                  },
                },
              },
            ],
            newOverTime: [
              ...(startDate ? [{ $match: { firstActivity: { $gte: startDate, $lte: endDate } } }] : []),
              { $group: { _id: customerBucketExpr, count: { $sum: 1 } } },
              { $sort: { _id: 1 } },
            ],
          },
        },
      ]),

      // 4. Service catalogue snapshot (independent of date range)
      Service.aggregate([{ $group: { _id: '$isActive', count: { $sum: 1 } } }]),

      // 5. Gallery snapshot (independent of date range)
      GalleryItem.aggregate([{ $group: { _id: '$isActive', count: { $sum: 1 } } }]),

      GalleryItem.find({ isActive: true })
        .sort({ createdAt: -1 })
        .limit(4)
        .select('title category imageUrl imageAlt createdAt')
        .lean(),

      // 6. Attention Required (always-current snapshot, independent of date range)
      Booking.countDocuments({ status: 'pending' }),
      Enquiry.countDocuments({
        $or: [
          { status: 'new' },
          { status: { $exists: false } },
          { status: null },
          { status: '' },
        ],
      }),
      // Count each booking ONCE even if multiple notification channels failed
      Booking.countDocuments({
        $or: [
          { emailNotificationStatus: 'failed' },
          { internalNotificationStatus: 'failed' },
          { whatsappNotificationStatus: 'failed' },
        ],
      }),
      Enquiry.countDocuments({ notificationStatus: 'failed' }),

      // 7. Recent Business Activity (excluding email, phone, receiptTokenHash, secrets)
      Booking.find({})
        .sort({ createdAt: -1 })
        .limit(5)
        .select('bookingId customerName status createdAt')
        .lean(),

      Enquiry.find({})
        .sort({ createdAt: -1 })
        .limit(5)
        .select('enquiryReference fullName subject status createdAt')
        .lean(),

      AuditLog.find({})
        .sort({ createdAt: -1 })
        .limit(5)
        .select('adminUsername action resourceType resourceId summary success createdAt')
        .lean(),
    ]);

    // Normalize booking facet
    const bFacet = bookingFacetRaw[0] || {};
    const bookingStatusMap = { pending: 0, reviewed: 0, confirmed: 0, cancelled: 0 };
    for (const s of bFacet.statusCounts || []) {
      if (s._id && bookingStatusMap[s._id] !== undefined) {
        bookingStatusMap[s._id] = s.count;
      }
    }
    const totalBookings = bFacet.total?.[0]?.count || 0;

    // Normalize enquiry facet
    const eFacet = enquiryFacetRaw[0] || {};
    const enquiryStatusMap = { new: 0, read: 0, in_progress: 0, resolved: 0 };
    for (const s of eFacet.statusCounts || []) {
      if (s._id && enquiryStatusMap[s._id] !== undefined) {
        enquiryStatusMap[s._id] = s.count;
      }
    }
    const totalEnquiries = eFacet.total?.[0]?.count || 0;

    // Normalize customer facet
    const cFacet = customerFacetRaw[0] || {};
    const cSummary = cFacet.summary?.[0] || {
      uniqueCustomers: 0,
      newCustomers: 0,
      returningCustomers: 0,
    };

    // Normalize service & gallery counts
    let activeServices = 0;
    let inactiveServices = 0;
    for (const s of serviceCountsRaw) {
      if (s._id === true) activeServices = s.count;
      else inactiveServices += s.count;
    }

    let activeGalleryItems = 0;
    let inactiveGalleryItems = 0;
    for (const g of galleryCountsRaw) {
      if (g._id === true) activeGalleryItems = g.count;
      else inactiveGalleryItems += g.count;
    }

    return response.status(200).json({
      meta: {
        range,
        granularity,
        timezone: DASHBOARD_TIMEZONE,
        startDate: startDate ? startDate.toISOString() : null,
        endDate: endDate.toISOString(),
        generatedAt: new Date().toISOString(),
      },
      kpis: {
        totalBookings,
        pendingBookings: bookingStatusMap.pending,
        reviewedBookings: bookingStatusMap.reviewed,
        confirmedBookings: bookingStatusMap.confirmed,
        cancelledBookings: bookingStatusMap.cancelled,
        totalEnquiries,
        unreadEnquiries: enquiryStatusMap.new,
        uniqueCustomers: cSummary.uniqueCustomers,
        activeServices,
      },
      bookings: {
        total: totalBookings,
        byStatus: bookingStatusMap,
        overTime: fillTimeSeriesBuckets(bFacet.timeSeries, config),
      },
      enquiries: {
        total: totalEnquiries,
        byStatus: enquiryStatusMap,
        overTime: fillTimeSeriesBuckets(eFacet.timeSeries, config),
      },
      services: {
        activeCount: activeServices,
        inactiveCount: inactiveServices,
        totalCount: activeServices + inactiveServices,
        topRequested: (bFacet.topServices || []).map((svc) => ({
          slug: svc._id,
          name: svc.name,
          bookingCount: svc.bookingCount,
          totalQuantity: svc.totalQuantity,
        })),
      },
      customers: {
        uniqueCount: cSummary.uniqueCustomers,
        newCount: cSummary.newCustomers,
        returningCount: cSummary.returningCustomers,
        definitionNote:
          'Derived from recorded bookings and enquiries grouped by normalized email.',
        newOverTime: fillTimeSeriesBuckets(cFacet.newOverTime, config),
      },
      gallery: {
        activeCount: activeGalleryItems,
        inactiveCount: inactiveGalleryItems,
        totalCount: activeGalleryItems + inactiveGalleryItems,
        latestItems: latestGalleryItems,
      },
      attentionRequired: {
        pendingBookings: attentionPendingBookings,
        unreadEnquiries: attentionUnreadEnquiries,
        failedBookingNotifications: attentionFailedBookingNotifs,
        failedEnquiryNotifications: attentionFailedEnquiryNotifs,
        totalAlerts:
          attentionPendingBookings +
          attentionUnreadEnquiries +
          attentionFailedBookingNotifs +
          attentionFailedEnquiryNotifs,
      },
      recentActivity: {
        bookings: recentBookings,
        enquiries: (recentEnquiries || []).map((e) => ({
          ...e,
          status: e.status || 'new',
        })),
        adminActions: recentAuditLogs,
      },
    });
  } catch (error) {
    next(error);
  }
}
