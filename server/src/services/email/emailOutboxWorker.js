import crypto from 'node:crypto';
import { isDatabaseConnected } from '../../config/db.js';
import Booking from '../../models/Booking.js';
import EmailOutbox from '../../models/EmailOutbox.js';
import Enquiry from '../../models/Enquiry.js';
import {
  OUTBOX_MAX_ATTEMPTS,
  computeFailureTransition,
  reconstructOutboxEmail,
  syncParentNotificationStatus,
} from './emailOutboxService.js';
import { sendEmail, validateEmailConfig } from './emailService.js';

export const OUTBOX_LEASE_DURATION_MS = 60_000; // 60s lease > 15s provider timeout
export const OUTBOX_SWEEP_INTERVAL_MS = 30_000; // 30s sweep while awake

/**
 * Factory creating a durable, lease-fenced MongoDB email outbox worker.
 * Supports dependency injection for deterministic unit and replica-set testing.
 */
export function createOutboxWorker(deps = {}) {
  const workerId = deps.workerId || `outbox_${crypto.randomUUID()}`;
  const OutboxModel = deps.EmailOutbox || EmailOutbox;
  const BookingModel = deps.Booking || Booking;
  const EnquiryModel = deps.Enquiry || Enquiry;
  const sender = deps.sender || sendEmail;
  const dbReadyCheck = deps.isDatabaseConnected || isDatabaseConnected;
  const configProvider = deps.validateEmailConfig || validateEmailConfig;
  const nowFn = deps.nowFn || (() => new Date());
  const randomFn = deps.randomFn || Math.random;
  const leaseDurationMs = deps.leaseDurationMs || OUTBOX_LEASE_DURATION_MS;
  const sweepIntervalMs = deps.sweepIntervalMs || OUTBOX_SWEEP_INTERVAL_MS;
  const quotaDelayMs = deps.quotaDelayMs;
  const maxConcurrency = Math.max(1, Math.min(3, Number(deps.maxConcurrency || 1)));

  let isRunning = false;
  let isStopping = false;
  let sweepTimer = null;
  let drainScheduled = false;
  const activePromises = new Set();

  async function reapExpiredOrExhaustedJobs() {
    if (isStopping || !dbReadyCheck() || typeof OutboxModel.find !== 'function') {
      return 0;
    }

    const now = nowFn();
    const candidates = await OutboxModel.find({
      $or: [
        { status: { $in: ['pending', 'retry'] }, expiresAt: { $lte: now } },
        { status: 'processing', leaseExpiresAt: { $lte: now }, expiresAt: { $lte: now } },
        {
          status: { $in: ['pending', 'retry'] },
          nextRetryAt: { $lte: now },
          $expr: {
            $gte: [
              { $ifNull: ['$attemptCount', 0] },
              { $ifNull: ['$maxAttempts', OUTBOX_MAX_ATTEMPTS] },
            ],
          },
        },
        {
          status: 'processing',
          leaseExpiresAt: { $lte: now },
          $expr: {
            $gte: [
              { $ifNull: ['$attemptCount', 0] },
              { $ifNull: ['$maxAttempts', OUTBOX_MAX_ATTEMPTS] },
            ],
          },
        },
      ],
    })
      .limit(25)
      .lean();

    let reaped = 0;
    for (const doc of candidates) {
      if (isStopping || !dbReadyCheck()) break;

      const isExpired = Boolean(doc.expiresAt && new Date(doc.expiresAt).getTime() <= now.getTime());
      const lastErrorCode = isExpired ? 'OUTBOX_EXPIRED' : 'MAX_ATTEMPTS_EXCEEDED';
      const lastErrorMessage = isExpired
        ? 'Email outbox job exceeded 72-hour maximum retry window.'
        : 'Email outbox job reached maximum delivery attempts after worker interruption.';

      const deadRes = await OutboxModel.updateOne(
        {
          _id: doc._id,
          status: doc.status,
          leaseVersion: doc.leaseVersion ?? 0,
        },
        {
          $set: {
            status: 'dead',
            lastErrorCode,
            lastErrorMessage,
            failedAt: now,
            leaseOwner: null,
            leaseExpiresAt: null,
          },
          $inc: { leaseVersion: 1 },
        },
      );

      if (deadRes?.matchedCount === 1 && deadRes?.modifiedCount === 1) {
        reaped += 1;
        await syncParentNotificationStatus(
          doc,
          { status: 'dead', code: lastErrorCode },
          { BookingModel, EnquiryModel },
        );
      }
    }

    return reaped;
  }

  async function claimNextJob() {
    if (isStopping || !dbReadyCheck()) return null;

    await reapExpiredOrExhaustedJobs();
    if (isStopping || !dbReadyCheck()) return null;

    const now = nowFn();
    return OutboxModel.findOneAndUpdate(
      {
        $and: [
          {
            $or: [
              { status: { $in: ['pending', 'retry'] }, nextRetryAt: { $lte: now } },
              { status: 'processing', leaseExpiresAt: { $lte: now } },
            ],
          },
          {
            $or: [
              { expiresAt: { $gt: now } },
              { expiresAt: { $exists: false } },
            ],
          },
          {
            $expr: {
              $lt: [
                { $ifNull: ['$attemptCount', 0] },
                { $ifNull: ['$maxAttempts', OUTBOX_MAX_ATTEMPTS] },
              ],
            },
          },
        ],
      },
      {
        $set: {
          status: 'processing',
          leaseOwner: workerId,
          leaseExpiresAt: new Date(now.getTime() + leaseDurationMs),
          lastAttemptAt: now,
        },
        $inc: {
          leaseVersion: 1,
          attemptCount: 1,
        },
      },
      {
        sort: { nextRetryAt: 1, createdAt: 1 },
        returnDocument: 'after',
      },
    ).lean();
  }

  async function processClaimedJob(job) {
    const emailConfig = configProvider();
    let result;
    let resolvedProvider = job.provider || emailConfig?.provider || '';

    const preSendNow = nowFn();
    const expiresAtMs = job.expiresAt ? new Date(job.expiresAt).getTime() : Infinity;
    const currentAttempt = Number(job.attemptCount || 0);
    const allowedAttempts = Number(job.maxAttempts || OUTBOX_MAX_ATTEMPTS);

    if (preSendNow.getTime() >= expiresAtMs || currentAttempt > allowedAttempts) {
      const errCode = preSendNow.getTime() >= expiresAtMs ? 'OUTBOX_EXPIRED' : 'MAX_ATTEMPTS_EXCEEDED';
      const errMsg =
        preSendNow.getTime() >= expiresAtMs
          ? 'Email outbox job exceeded 72-hour maximum retry window.'
          : 'Email outbox job reached maximum delivery attempts after worker interruption.';

      const deadUpdate = await OutboxModel.updateOne(
        {
          _id: job._id,
          status: 'processing',
          leaseOwner: workerId,
          leaseVersion: job.leaseVersion,
        },
        {
          $set: {
            status: 'dead',
            provider: resolvedProvider,
            lastErrorCode: errCode,
            lastErrorMessage: errMsg,
            failedAt: preSendNow,
            leaseOwner: null,
            leaseExpiresAt: null,
          },
        },
      );

      if (deadUpdate.matchedCount !== 1 || deadUpdate.modifiedCount !== 1) {
        console.warn(
          `[outbox] Fenced out stale worker ${workerId} dead-lettering job ${job.jobId} (leaseVersion ${job.leaseVersion}).`,
        );
        return { outcome: 'fenced', jobId: job.jobId };
      }

      await syncParentNotificationStatus(
        job,
        { status: 'dead', code: errCode },
        { BookingModel, EnquiryModel },
      );
      return { outcome: 'dead', code: errCode, jobId: job.jobId };
    }

    try {
      const reconstructed = await reconstructOutboxEmail(job, {
        BookingModel,
        EnquiryModel,
        configOverride: emailConfig,
        adminNotificationEmail: deps.adminNotificationEmail,
        emailFrom: deps.emailFrom,
        emailReplyTo: deps.emailReplyTo,
      });

      if (!reconstructed.ok) {
        result = {
          success: false,
          id: null,
          code: reconstructed.code,
          error: reconstructed.error,
        };
      } else {
        resolvedProvider = reconstructed.provider || resolvedProvider;
        result = await sender(reconstructed.emailParams);
      }
    } catch (err) {
      result = {
        success: false,
        id: null,
        code: err?.code || 'OUTBOX_SEND_EXCEPTION',
        error: err?.message || 'Unexpected exception while sending outbox email.',
      };
    }

    const finishedAt = nowFn();

    // Fence update: ONLY update if THIS worker still holds the exact active lease!
    if (result?.success) {
      const sentUpdate = await OutboxModel.updateOne(
        {
          _id: job._id,
          status: 'processing',
          leaseOwner: workerId,
          leaseVersion: job.leaseVersion,
        },
        {
          $set: {
            status: 'sent',
            provider: resolvedProvider,
            providerMessageId: String(result.id || '').slice(0, 160),
            lastErrorCode: '',
            lastErrorMessage: '',
            sentAt: finishedAt,
            leaseOwner: null,
            leaseExpiresAt: null,
          },
        },
      );

      if (sentUpdate.matchedCount !== 1 || sentUpdate.modifiedCount !== 1) {
        console.warn(
          `[outbox] Fenced out stale worker ${workerId} completing job ${job.jobId} (leaseVersion ${job.leaseVersion}).`,
        );
        return { outcome: 'fenced', jobId: job.jobId };
      }

      await syncParentNotificationStatus(
        job,
        { status: 'sent', sentAt: finishedAt },
        { BookingModel, EnquiryModel },
      );
      return { outcome: 'sent', jobId: job.jobId };
    }

    // Failure path: classify retryable, quota, or permanent -> 'retry' or 'dead'
    const transition = computeFailureTransition({
      job,
      rawCode: result?.code || 'SEND_FAILED',
      rawMessage: result?.error || 'Email delivery failed.',
      now: finishedAt,
      quotaDelayMs,
      randomFn,
    });

    const failUpdate = await OutboxModel.updateOne(
      {
        _id: job._id,
        status: 'processing',
        leaseOwner: workerId,
        leaseVersion: job.leaseVersion,
      },
      {
        $set: {
          status: transition.status,
          provider: resolvedProvider,
          nextRetryAt: transition.nextRetryAt,
          lastErrorCode: transition.code,
          lastErrorMessage: transition.message,
          failedAt: transition.failedAt,
          leaseOwner: null,
          leaseExpiresAt: null,
        },
      },
    );

    if (failUpdate.matchedCount !== 1 || failUpdate.modifiedCount !== 1) {
      console.warn(
        `[outbox] Fenced out stale worker ${workerId} failing job ${job.jobId} (leaseVersion ${job.leaseVersion}).`,
      );
      return { outcome: 'fenced', jobId: job.jobId };
    }

    await syncParentNotificationStatus(
      job,
      { status: transition.status, code: transition.code },
      { BookingModel, EnquiryModel },
    );
    return { outcome: transition.status, code: transition.code, jobId: job.jobId };
  }

  /**
   * Drains due jobs up to concurrency ceiling until queue has no due items or stopping.
   */
  async function drainDueJobs() {
    if (isStopping || !dbReadyCheck()) return 0;

    let processed = 0;
    while (!isStopping && dbReadyCheck()) {
      if (activePromises.size >= maxConcurrency) {
        break;
      }

      const job = await claimNextJob();
      if (!job) break;

      const taskPromise = processClaimedJob(job)
        .then(() => {
          processed += 1;
        })
        .catch((err) => {
          console.error('[outbox] Job processing error:', err?.message || err);
        })
        .finally(() => {
          activePromises.delete(taskPromise);
        });

      activePromises.add(taskPromise);

      if (activePromises.size >= maxConcurrency) {
        await Promise.race(activePromises);
      }
    }

    if (activePromises.size > 0) {
      await Promise.allSettled(Array.from(activePromises));
    }

    return processed;
  }

  function nudge() {
    if (isStopping || !isRunning || drainScheduled) return;
    drainScheduled = true;
    const handle = setImmediate(() => {
      drainScheduled = false;
      drainDueJobs().catch((err) => {
        console.error('[outbox] Nudge drain error:', err?.message || err);
      });
    });
    if (typeof handle.unref === 'function') {
      handle.unref();
    }
  }

  function start() {
    if (isRunning) return;
    isStopping = false;
    isRunning = true;

    // Immediate startup recovery sweep
    nudge();

    sweepTimer = setInterval(() => {
      if (!isStopping && dbReadyCheck()) {
        drainDueJobs().catch((err) => {
          console.error('[outbox] Sweep error:', err?.message || err);
        });
      }
    }, sweepIntervalMs);

    if (typeof sweepTimer.unref === 'function') {
      sweepTimer.unref();
    }
  }

  async function stop({ timeoutMs = 17_000 } = {}) {
    isStopping = true;
    isRunning = false;

    if (sweepTimer) {
      clearInterval(sweepTimer);
      sweepTimer = null;
    }

    if (activePromises.size === 0) {
      return { drained: true, remainingActive: 0 };
    }

    const inFlight = Promise.allSettled(Array.from(activePromises));
    let timeoutHandle = null;

    await Promise.race([
      inFlight,
      new Promise((resolve) => {
        timeoutHandle = setTimeout(resolve, timeoutMs);
        if (typeof timeoutHandle.unref === 'function') {
          timeoutHandle.unref();
        }
      }),
    ]);

    if (timeoutHandle) clearTimeout(timeoutHandle);

    return {
      drained: activePromises.size === 0,
      remainingActive: activePromises.size,
    };
  }

  return {
    workerId,
    start,
    stop,
    nudge,
    drainDueJobs,
    claimNextJob,
    processClaimedJob,
    isRunning: () => isRunning,
    getActiveCount: () => activePromises.size,
  };
}

const defaultOutboxWorker = createOutboxWorker();

export function startOutboxWorker() {
  defaultOutboxWorker.start();
}

export function stopOutboxWorker(options) {
  return defaultOutboxWorker.stop(options);
}

export function nudgeOutboxWorker() {
  defaultOutboxWorker.nudge();
}

export default defaultOutboxWorker;
