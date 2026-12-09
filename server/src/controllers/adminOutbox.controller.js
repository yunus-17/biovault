import mongoose from 'mongoose';
import Booking from '../models/Booking.js';
import EmailOutbox, {
  OUTBOX_JOB_TYPES,
  OUTBOX_STATUSES,
} from '../models/EmailOutbox.js';
import Enquiry from '../models/Enquiry.js';
import { recordAuditEvent } from '../services/audit/auditLogger.js';
import {
  OUTBOX_MAX_ATTEMPTS,
  syncParentNotificationStatus,
} from '../services/email/emailOutboxService.js';
import { nudgeOutboxWorker } from '../services/email/emailOutboxWorker.js';
import { sanitizeString } from '../utils/sanitize.js';

function serializeOutboxJob(job) {
  return {
    jobId: job.jobId,
    jobType: job.jobType,
    entityType: job.entityType,
    entityId: job.entityId,
    entityReference: job.entityReference,
    recipientRole: job.recipientRole,
    status: job.status,
    attemptCount: job.attemptCount,
    maxAttempts: job.maxAttempts,
    nextRetryAt: job.nextRetryAt,
    expiresAt: job.expiresAt,
    provider: job.provider || '',
    providerMessageId: job.providerMessageId || '',
    lastErrorCode: job.lastErrorCode || '',
    lastErrorMessage: job.lastErrorMessage || '',
    manualRetryCount: job.manualRetryCount || 0,
    lastManualRetryBy: job.lastManualRetryBy || '',
    lastManualRetryAt: job.lastManualRetryAt || null,
    lastAttemptAt: job.lastAttemptAt || null,
    sentAt: job.sentAt || null,
    failedAt: job.failedAt || null,
    createdAt: job.createdAt,
    updatedAt: job.updatedAt,
  };
}

export function createAdminOutboxHandlers(deps = {}) {
  const OutboxModel = deps.models?.EmailOutbox || EmailOutbox;
  const BookingModel = deps.models?.Booking || Booking;
  const EnquiryModel = deps.models?.Enquiry || Enquiry;
  const auditWriter = deps.recordAuditEvent || recordAuditEvent;
  const outboxNudger = deps.outboxNudger || nudgeOutboxWorker;

  async function listOutboxJobs(request, response, next) {
    try {
      const rawStatus = sanitizeString(request.query.status, 30).toLowerCase();
      const rawJobType = sanitizeString(request.query.jobType, 60).toLowerCase();
      const rawEntityRef = sanitizeString(request.query.entityReference, 80);

      const page = Math.max(1, Number.parseInt(request.query.page, 10) || 1);
      const limit = Math.min(100, Math.max(1, Number.parseInt(request.query.limit, 10) || 25));
      const skip = (page - 1) * limit;

      const filter = {};
      if (rawStatus && rawStatus !== 'all' && OUTBOX_STATUSES.includes(rawStatus)) {
        filter.status = rawStatus;
      }
      if (rawJobType && rawJobType !== 'all' && OUTBOX_JOB_TYPES.includes(rawJobType)) {
        filter.jobType = rawJobType;
      }
      if (rawEntityRef) {
        const escaped = rawEntityRef.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        filter.entityReference = new RegExp(escaped, 'i');
      }

      const [jobs, total, byStatusAgg, byTypeAgg] = await Promise.all([
        OutboxModel.find(filter)
          .sort({ createdAt: -1 })
          .skip(skip)
          .limit(limit)
          .lean(),
        OutboxModel.countDocuments(filter),
        OutboxModel.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
        OutboxModel.aggregate([{ $group: { _id: '$jobType', count: { $sum: 1 } } }]),
      ]);

      const statusSummary = {
        pending: 0,
        processing: 0,
        retry: 0,
        sent: 0,
        dead: 0,
        cancelled: 0,
      };
      for (const row of byStatusAgg) {
        if (row?._id && Object.prototype.hasOwnProperty.call(statusSummary, row._id)) {
          statusSummary[row._id] = row.count;
        }
      }

      const jobTypeSummary = {
        booking_customer_confirmation: 0,
        booking_admin_notification: 0,
        enquiry_admin_notification: 0,
      };
      for (const row of byTypeAgg) {
        if (row?._id && Object.prototype.hasOwnProperty.call(jobTypeSummary, row._id)) {
          jobTypeSummary[row._id] = row.count;
        }
      }

      return response.status(200).json({
        jobs: jobs.map(serializeOutboxJob),
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / limit)),
        },
        summary: {
          byStatus: statusSummary,
          byJobType: jobTypeSummary,
        },
      });
    } catch (error) {
      return next(error);
    }
  }

  async function retryOutboxJob(request, response, next) {
    try {
      const rawParam = sanitizeString(request.params.jobId, 80);
      if (!rawParam) {
        return response.status(400).json({
          error: { code: 'INVALID_JOB_ID', message: 'Valid outbox jobId is required.' },
        });
      }

      const lookupQuery = mongoose.Types.ObjectId.isValid(rawParam)
        ? { $or: [{ jobId: rawParam }, { _id: rawParam }] }
        : { jobId: rawParam };

      const existing = await OutboxModel.findOne(lookupQuery).lean();
      if (!existing) {
        return response.status(404).json({
          error: { code: 'OUTBOX_JOB_NOT_FOUND', message: 'Email outbox job not found.' },
        });
      }

      if (existing.status === 'processing') {
        return response.status(409).json({
          error: {
            code: 'JOB_IN_FLIGHT',
            message: 'This email job is currently being processed. Please wait shortly.',
          },
        });
      }

      const force = request.body?.force === true;
      if (existing.status === 'sent') {
        if (!force) {
          return response.status(409).json({
            error: {
              code: 'JOB_ALREADY_SENT',
              message:
                'This email notification has already been sent and cannot be retried without explicit force authorization.',
            },
          });
        }
        if (request.admin?.role !== 'superadmin') {
          return response.status(403).json({
            error: {
              code: 'FORCE_RETRY_FORBIDDEN',
              message: 'Only superadmin users are authorized to force-resend an already delivered email.',
            },
          });
        }
      }

      const now = new Date();
      const extendedExpiresAt = new Date(
        Math.max(
          existing.expiresAt ? new Date(existing.expiresAt).getTime() : 0,
          now.getTime() + 24 * 60 * 60 * 1000,
        ),
      );
      const grantedMaxAttempts = Math.max(
        existing.maxAttempts || OUTBOX_MAX_ATTEMPTS,
        (existing.attemptCount || 0) + 3,
      );

      const updated = await OutboxModel.findOneAndUpdate(
        {
          _id: existing._id,
          status: existing.status,
        },
        {
          $set: {
            status: 'pending',
            nextRetryAt: now,
            expiresAt: extendedExpiresAt,
            maxAttempts: grantedMaxAttempts,
            leaseOwner: null,
            leaseExpiresAt: null,
            lastManualRetryBy: request.admin?.username || 'admin',
            lastManualRetryAt: now,
          },
          $inc: {
            manualRetryCount: 1,
            leaseVersion: 1,
          },
        },
        { returnDocument: 'after' },
      ).lean();

      if (!updated) {
        return response.status(409).json({
          error: {
            code: 'OUTBOX_STATE_CONFLICT',
            message: 'Job status changed concurrently. Please refresh and try again.',
          },
        });
      }

      await syncParentNotificationStatus(
        updated,
        { status: 'pending' },
        { BookingModel, EnquiryModel },
      );

      const auditAction =
        existing.status === 'sent' && force
          ? 'EMAIL_OUTBOX_FORCE_RETRY'
          : 'EMAIL_OUTBOX_MANUAL_RETRY';

      await auditWriter({
        request,
        adminId: request.admin?.id || null,
        adminUsername: request.admin?.username || '',
        action: auditAction,
        resourceType: 'email_outbox',
        resourceId: updated.jobId,
        summary: `${force ? 'Forced' : 'Manual'} retry queued for ${updated.jobType} (${updated.entityReference}).`,
        metadata: {
          jobId: updated.jobId,
          jobType: updated.jobType,
          entityReference: updated.entityReference,
          previousStatus: existing.status,
          force,
        },
        success: true,
      });

      if (typeof outboxNudger === 'function') {
        try {
          outboxNudger();
        } catch {
          // Non-blocking nudge failure does not invalidate queued retry
        }
      }

      return response.status(200).json({
        message: 'Email notification retry queued successfully.',
        job: serializeOutboxJob(updated),
      });
    } catch (error) {
      return next(error);
    }
  }

  return {
    listOutboxJobs,
    retryOutboxJob,
  };
}

const defaultHandlers = createAdminOutboxHandlers();
export const listOutboxJobs = defaultHandlers.listOutboxJobs;
export const retryOutboxJob = defaultHandlers.retryOutboxJob;
