import AuditLog, { AUDIT_ACTIONS, AUDIT_RESOURCE_TYPES } from '../models/AuditLog.js';

/**
 * GET /api/admin/audit-logs
 * Read-only paginated audit log viewer with filtering and search.
 */
export async function listAdminAuditLogs(request, response, next) {
  try {
    const page = Math.max(1, parseInt(request.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(request.query.limit, 10) || 20));
    const skip = (page - 1) * limit;

    const filter = {};

    const actionParam = request.query.action?.trim();
    if (actionParam && actionParam !== 'all' && AUDIT_ACTIONS.includes(actionParam)) {
      filter.action = actionParam;
    }

    const resourceParam = request.query.resourceType?.trim()?.toLowerCase();
    if (resourceParam && resourceParam !== 'all' && AUDIT_RESOURCE_TYPES.includes(resourceParam)) {
      filter.resourceType = resourceParam;
    }

    const successParam = request.query.success?.trim()?.toLowerCase();
    if (successParam === 'true') {
      filter.success = true;
    } else if (successParam === 'false') {
      filter.success = false;
    }

    const rawSearch = request.query.search;
    if (rawSearch && typeof rawSearch === 'string' && rawSearch.trim()) {
      const escaped = rawSearch.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(escaped, 'i');
      filter.$or = [
        { adminUsername: regex },
        { resourceId: regex },
        { summary: regex },
        { action: regex },
      ];
    }

    const { dateFrom, dateTo } = request.query;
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
      if (Object.keys(filter.createdAt).length === 0) {
        delete filter.createdAt;
      }
    }

    const [logs, total, allCount, failedCount, authCount] = await Promise.all([
      AuditLog.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .select('-__v')
        .lean(),
      AuditLog.countDocuments(filter),
      AuditLog.countDocuments({}),
      AuditLog.countDocuments({ success: false }),
      AuditLog.countDocuments({ resourceType: 'auth' }),
    ]);

    const totalPages = Math.max(1, Math.ceil(total / limit));

    return response.status(200).json({
      logs,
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
        failed: failedCount,
        auth: authCount,
      },
      filters: {
        actions: AUDIT_ACTIONS,
        resourceTypes: AUDIT_RESOURCE_TYPES,
      },
    });
  } catch (error) {
    next(error);
  }
}
