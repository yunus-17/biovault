import mongoose from 'mongoose';
import AuditLog, { AUDIT_ACTIONS, AUDIT_RESOURCE_TYPES } from '../models/AuditLog.js';
import { recordAuditEvent } from '../services/audit/auditLogger.js';

const MAX_BULK_AUDIT_DELETE = 50;
const PROTECTED_META_AUDIT_ACTIONS = new Set(['AUDIT_LOG_DELETED', 'AUDIT_LOGS_BULK_DELETED']);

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

/**
 * DELETE /api/admin/audit-logs/:id
 * Controlled deletion of a single non-meta audit log entry (superadmin only).
 * Records one summary deletion audit event outside DB hooks so no deletion loop occurs.
 */
export async function deleteAdminAuditLog(request, response, next) {
  try {
    const { id } = request.params;
    if (!id || !mongoose.Types.ObjectId.isValid(id)) {
      return response.status(400).json({
        error: {
          code: 'INVALID_AUDIT_LOG_ID',
          message: 'Invalid audit log ID.',
        },
      });
    }

    const existing = await AuditLog.findById(id).lean();
    if (!existing) {
      return response.status(404).json({
        error: {
          code: 'AUDIT_LOG_NOT_FOUND',
          message: 'Audit log record not found.',
        },
      });
    }

    if (PROTECTED_META_AUDIT_ACTIONS.has(existing.action)) {
      return response.status(409).json({
        error: {
          code: 'META_AUDIT_PROTECTED',
          message: 'Audit deletion trail records cannot be deleted.',
        },
      });
    }

    const delResult = await AuditLog.deleteOne({
      _id: existing._id,
      action: { $nin: Array.from(PROTECTED_META_AUDIT_ACTIONS) },
    });

    if (!delResult.deletedCount) {
      return response.status(404).json({
        error: {
          code: 'AUDIT_LOG_NOT_FOUND',
          message: 'Audit log record could not be deleted or was already removed.',
        },
      });
    }

    await recordAuditEvent({
      request,
      action: 'AUDIT_LOG_DELETED',
      resourceType: 'audit_log',
      resourceId: existing._id.toString(),
      summary: `Superadmin deleted 1 audit log record (${existing.action}).`,
      metadata: {
        deletedCount: 1,
        deletedAction: existing.action,
        deletedActor: existing.adminUsername,
      },
      success: true,
    });

    return response.status(200).json({
      success: true,
      deletedCount: 1,
      deletedId: existing._id.toString(),
      message: 'Deleted 1 audit log record.',
    });
  } catch (error) {
    next(error);
  }
}

/**
 * DELETE /api/admin/audit-logs
 * Controlled bulk cleanup of explicitly selected audit log IDs (superadmin only, max 50).
 * Never accepts wildcard/filter-based wipe queries and refuses to delete all logs in bulk.
 */
export async function bulkDeleteAdminAuditLogs(request, response, next) {
  try {
    const rawIds = request.body?.ids;
    if (!Array.isArray(rawIds) || rawIds.length === 0) {
      return response.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Provide a non-empty array of selected audit log IDs.',
        },
      });
    }

    const uniqueIds = [...new Set(rawIds.map((val) => String(val || '').trim()).filter(Boolean))];
    if (uniqueIds.length === 0) {
      return response.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'No valid audit log IDs were supplied.',
        },
      });
    }

    if (uniqueIds.length > MAX_BULK_AUDIT_DELETE) {
      return response.status(400).json({
        error: {
          code: 'BULK_DELETE_LIMIT_EXCEEDED',
          message: `Bulk cleanup is limited to ${MAX_BULK_AUDIT_DELETE} selected records per request.`,
        },
      });
    }

    for (const id of uniqueIds) {
      if (!mongoose.Types.ObjectId.isValid(id)) {
        return response.status(400).json({
          error: {
            code: 'INVALID_AUDIT_LOG_ID',
            message: `Invalid audit log ID: ${id}`,
          },
        });
      }
    }

    const objectIds = uniqueIds.map((id) => new mongoose.Types.ObjectId(id));
    const [matchingDocs, totalAuditLogs] = await Promise.all([
      AuditLog.find({ _id: { $in: objectIds } }).select('_id action').lean(),
      AuditLog.countDocuments({}),
    ]);

    if (matchingDocs.length === 0) {
      return response.status(404).json({
        error: {
          code: 'AUDIT_LOG_NOT_FOUND',
          message: 'No matching audit log records were found.',
        },
      });
    }

    const protectedDocs = matchingDocs.filter((d) => PROTECTED_META_AUDIT_ACTIONS.has(d.action));
    if (protectedDocs.length > 0) {
      return response.status(409).json({
        error: {
          code: 'META_AUDIT_PROTECTED',
          message: 'Selection includes protected audit deletion trail records that cannot be deleted.',
        },
      });
    }

    if (totalAuditLogs > 1 && matchingDocs.length >= totalAuditLogs) {
      return response.status(400).json({
        error: {
          code: 'CANNOT_DELETE_ALL_AUDIT_LOGS',
          message: 'Cannot delete all remaining audit logs at once. Retain at least one historical record.',
        },
      });
    }

    const deletableIds = matchingDocs.map((d) => d._id);
    const deleteResult = await AuditLog.deleteMany({
      _id: { $in: deletableIds },
      action: { $nin: Array.from(PROTECTED_META_AUDIT_ACTIONS) },
    });

    const deletedCount = deleteResult.deletedCount || 0;
    if (deletedCount > 0) {
      await recordAuditEvent({
        request,
        action: 'AUDIT_LOGS_BULK_DELETED',
        resourceType: 'audit_log',
        summary: `Superadmin bulk-deleted ${deletedCount} selected audit log record(s).`,
        metadata: {
          deletedCount,
          deletedIdsSample: deletableIds.slice(0, 10).map((id) => id.toString()),
        },
        success: true,
      });
    }

    return response.status(200).json({
      success: true,
      deletedCount,
      deletedIds: deletableIds.map((id) => id.toString()),
      message: `Deleted ${deletedCount} selected audit log record(s).`,
    });
  } catch (error) {
    next(error);
  }
}
