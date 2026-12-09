import crypto from 'node:crypto';
import mongoosePkg from 'mongoose';
import BookingModel from '../models/Booking.js';
import EmailOutboxModel from '../models/EmailOutbox.js';
import IdempotencyRecordModel from '../models/IdempotencyRecord.js';
import AbandonedIdempotencyKeyModel from '../models/AbandonedIdempotencyKey.js';
import {
  deriveVersionedReceiptToken,
  hashToken,
  verifyTokenHash,
} from '../utils/tokenUtils.js';

export const UUID_V4_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const RECOVERY_TOKEN_REGEX = /^[A-Za-z0-9_-]{32,128}$/;

export const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
export const LEASE_DURATION_MS = 120 * 1000; // 120 seconds (safely exceeds 60s default tx limit)

export function createIdempotencyError(status, code, message, extra = {}) {
  const err = new Error(message);
  err.status = status;
  err.code = code;
  Object.assign(err, extra);
  return err;
}

function getDefaultModels(overrides = {}) {
  return {
    mongoose: overrides.mongoose || mongoosePkg,
    Booking: overrides.Booking || BookingModel,
    EmailOutbox: overrides.EmailOutbox || EmailOutboxModel,
    IdempotencyRecord: overrides.IdempotencyRecord || IdempotencyRecordModel,
    AbandonedIdempotencyKey:
      overrides.AbandonedIdempotencyKey || AbandonedIdempotencyKeyModel,
  };
}

export function isValidUuidV4(value) {
  return typeof value === 'string' && UUID_V4_REGEX.test(value.trim());
}

export function isValidRecoveryToken(value) {
  return typeof value === 'string' && RECOVERY_TOKEN_REGEX.test(value.trim());
}

/**
 * Helper to verify that a completed IdempotencyRecord has a matching permanent Booking.
 * Fails closed with INTEGRITY_FAILURE_MISSING_BOOKING if the booking cannot be found.
 */
async function verifyCompletedBookingOrFail(key, Booking, session = null) {
  const query = Booking.findOne({ idempotencyKey: key });
  if (session) query.session(session);
  const booking = await query.lean();

  if (!booking) {
    throw createIdempotencyError(
      500,
      'INTEGRITY_FAILURE_MISSING_BOOKING',
      'Booking integrity check failed. Please contact support.',
    );
  }
  return booking;
}

/**
 * Retry-safe submission initialization.
 * Binds client-generated initRequestId + recoveryTokenHash to a backend-assigned idempotencyKey.
 */
export async function initIdempotencySession({
  initRequestId,
  recoveryToken,
  nowFn = () => new Date(),
  models = {},
}) {
  if (!isValidUuidV4(initRequestId)) {
    throw createIdempotencyError(
      400,
      'INVALID_INIT_REQUEST_ID',
      'A valid UUID v4 initialization request ID is required.',
    );
  }
  if (!isValidRecoveryToken(recoveryToken)) {
    throw createIdempotencyError(
      400,
      'INVALID_RECOVERY_TOKEN_FORMAT',
      'A valid high-entropy recovery capability token is required.',
    );
  }

  const { IdempotencyRecord, AbandonedIdempotencyKey } = getDefaultModels(models);
  const cleanInitId = initRequestId.trim().toLowerCase();
  const cleanToken = recoveryToken.trim();
  const recoveryTokenHash = hashToken(cleanToken);

  const resolveExisting = async (existing) => {
    if (!verifyTokenHash(cleanToken, existing.recoveryTokenHash)) {
      throw createIdempotencyError(
        403,
        'INVALID_RECOVERY_TOKEN',
        'Invalid recovery capability for this initialization session.',
      );
    }

    const now = nowFn();
    if (existing.expiresAt && new Date(existing.expiresAt).getTime() <= now.getTime()) {
      throw createIdempotencyError(
        409,
        'IDEMPOTENCY_KEY_EXPIRED',
        'This submission session has expired. Please refresh to start a new enquiry.',
      );
    }

    const isAbandoned =
      existing.status === 'abandoned' ||
      Boolean(await AbandonedIdempotencyKey.exists({ key: existing.key }));
    if (isAbandoned) {
      throw createIdempotencyError(
        409,
        'IDEMPOTENCY_KEY_ABANDONED',
        'This submission session was already abandoned.',
      );
    }

    return {
      statusCode: 200,
      idempotencyKey: existing.key,
      status: existing.status,
    };
  };

  const existing = await IdempotencyRecord.findOne({ initRequestId: cleanInitId })
    .select('+recoveryTokenHash')
    .lean();
  if (existing) {
    return resolveExisting(existing);
  }

  const idempotencyKey = crypto.randomUUID();
  const now = nowFn();
  const expiresAt = new Date(now.getTime() + SEVEN_DAYS_MS);

  try {
    await IdempotencyRecord.create({
      key: idempotencyKey,
      initRequestId: cleanInitId,
      recoveryTokenHash,
      status: 'initialized',
      leaseVersion: 0,
      expiresAt,
    });
    return {
      statusCode: 201,
      idempotencyKey,
      status: 'initialized',
    };
  } catch (error) {
    if (error?.code === 11000) {
      const winner = await IdempotencyRecord.findOne({ initRequestId: cleanInitId })
        .select('+recoveryTokenHash')
        .lean();
      if (winner) {
        return resolveExisting(winner);
      }
    }
    throw error;
  }
}

/**
 * Authorized status check for an existing idempotency key.
 * Zero disclosure for missing/invalid tokens or post-TTL expired records.
 */
export async function getIdempotencyStatus({
  key,
  recoveryToken,
  nowFn = () => new Date(),
  secretRegistry = null,
  models = {},
}) {
  if (!isValidUuidV4(key)) {
    throw createIdempotencyError(
      400,
      'INVALID_IDEMPOTENCY_KEY',
      'A valid UUID v4 idempotency key is required.',
    );
  }
  if (!recoveryToken) {
    throw createIdempotencyError(
      401,
      'RECOVERY_TOKEN_REQUIRED',
      'Recovery authorization token is required.',
    );
  }
  if (!isValidRecoveryToken(recoveryToken)) {
    throw createIdempotencyError(
      403,
      'INVALID_RECOVERY_TOKEN',
      'Invalid recovery authorization token.',
    );
  }

  const { IdempotencyRecord, AbandonedIdempotencyKey, Booking } = getDefaultModels(models);
  const cleanKey = key.trim().toLowerCase();
  const cleanToken = recoveryToken.trim();

  const [record, abandonedMarker] = await Promise.all([
    IdempotencyRecord.findOne({ key: cleanKey }).select('+recoveryTokenHash').lean(),
    AbandonedIdempotencyKey.findOne({ key: cleanKey }).select('+recoveryTokenHash').lean(),
  ]);

  if (record) {
    if (!verifyTokenHash(cleanToken, record.recoveryTokenHash)) {
      throw createIdempotencyError(
        403,
        'INVALID_RECOVERY_TOKEN',
        'Invalid recovery authorization token.',
      );
    }

    const now = nowFn();
    if (record.expiresAt && new Date(record.expiresAt).getTime() <= now.getTime()) {
      throw createIdempotencyError(
        409,
        'IDEMPOTENCY_KEY_EXPIRED',
        'The 7-day idempotent recovery window for this session has expired.',
      );
    }

    if (record.status === 'abandoned' || abandonedMarker) {
      throw createIdempotencyError(
        409,
        'IDEMPOTENCY_KEY_ABANDONED',
        'This enquiry submission was explicitly abandoned.',
      );
    }

    if (record.status === 'completed') {
      const booking = await verifyCompletedBookingOrFail(cleanKey, Booking);
      const { token: receiptToken } = deriveVersionedReceiptToken({
        bookingId: booking.bookingId,
        idempotencyKey: cleanKey,
        version: booking.receiptTokenVersion || record.tokenVersion || 'v1',
        secretRegistry,
      });
      return {
        status: 'completed',
        bookingId: booking.bookingId,
        receiptToken,
        booking,
      };
    }

    if (record.status === 'in_progress') {
      return {
        status: 'in_progress',
        retryAfter: 2,
      };
    }

    return {
      status: 'initialized',
    };
  }

  // Record missing (unregistered OR deleted after 7-day TTL)
  if (abandonedMarker) {
    if (!verifyTokenHash(cleanToken, abandonedMarker.recoveryTokenHash)) {
      throw createIdempotencyError(
        403,
        'INVALID_RECOVERY_TOKEN',
        'Invalid recovery authorization token.',
      );
    }
    throw createIdempotencyError(
      409,
      'IDEMPOTENCY_KEY_ABANDONED',
      'This enquiry submission was explicitly abandoned.',
    );
  }

  // Check permanent booking without disclosing bookingId or PII
  const bookingExists = await Booking.exists({ idempotencyKey: cleanKey });
  if (bookingExists) {
    throw createIdempotencyError(
      409,
      'IDEMPOTENCY_KEY_EXPIRED',
      'The 7-day idempotent recovery window for this session has expired.',
    );
  }

  return null;
}

/**
 * Authenticated, transactional abandonment.
 * Contends on the same IdempotencyRecord document as booking commit via conditional write.
 * Never creates a tombstone for unknown/unregistered keys.
 */
export async function abandonIdempotencySession({
  key,
  recoveryToken,
  nowFn = () => new Date(),
  models = {},
}) {
  if (!isValidUuidV4(key)) {
    throw createIdempotencyError(
      400,
      'INVALID_IDEMPOTENCY_KEY',
      'A valid UUID v4 idempotency key is required.',
    );
  }
  if (!recoveryToken) {
    throw createIdempotencyError(
      401,
      'RECOVERY_TOKEN_REQUIRED',
      'Recovery authorization token is required.',
    );
  }
  if (!isValidRecoveryToken(recoveryToken)) {
    throw createIdempotencyError(
      403,
      'INVALID_RECOVERY_TOKEN',
      'Invalid recovery authorization token.',
    );
  }

  const { mongoose, IdempotencyRecord, AbandonedIdempotencyKey, Booking } =
    getDefaultModels(models);
  const cleanKey = key.trim().toLowerCase();
  const cleanToken = recoveryToken.trim();
  const recoveryTokenHash = hashToken(cleanToken);

  const reconcileOutsideSession = async () => {
    const [marker, rec, bookingExists] = await Promise.all([
      AbandonedIdempotencyKey.findOne({ key: cleanKey }).select('+recoveryTokenHash').lean(),
      IdempotencyRecord.findOne({ key: cleanKey }).select('+recoveryTokenHash').lean(),
      Booking.exists({ idempotencyKey: cleanKey }),
    ]);

    if (marker) {
      if (!verifyTokenHash(cleanToken, marker.recoveryTokenHash)) {
        throw createIdempotencyError(403, 'INVALID_RECOVERY_TOKEN', 'Invalid recovery authorization token.');
      }
      return { status: 'abandoned', message: 'Enquiry submission safely abandoned.' };
    }

    if (rec) {
      if (!verifyTokenHash(cleanToken, rec.recoveryTokenHash)) {
        throw createIdempotencyError(403, 'INVALID_RECOVERY_TOKEN', 'Invalid recovery authorization token.');
      }
      const now = nowFn();
      if (rec.expiresAt && new Date(rec.expiresAt).getTime() <= now.getTime()) {
        throw createIdempotencyError(409, 'IDEMPOTENCY_KEY_EXPIRED', 'The 7-day idempotent recovery window has expired.');
      }
      if (rec.status === 'abandoned') {
        return { status: 'abandoned', message: 'Enquiry submission safely abandoned.' };
      }
      if (rec.status === 'completed') {
        const booking = await verifyCompletedBookingOrFail(cleanKey, Booking);
        return {
          status: 'already_completed',
          bookingId: booking.bookingId,
          message: `Your booking enquiry was already recorded under reference ${booking.bookingId}.`,
        };
      }
      throw createIdempotencyError(
        503,
        'TRANSACTION_OUTCOME_UNCERTAIN',
        'Unable to confirm cancellation right now. Please try again shortly.',
      );
    }

    if (bookingExists) {
      throw createIdempotencyError(
        409,
        'IDEMPOTENCY_KEY_EXPIRED',
        'The 7-day idempotent recovery window for this session has expired.',
      );
    }

    throw createIdempotencyError(
      503,
      'TRANSACTION_OUTCOME_UNCERTAIN',
      'Unable to confirm cancellation right now. Please try again shortly.',
    );
  };

  const session = await mongoose.startSession();
  let outcome = null;

  try {
    await session.withTransaction(async () => {
      const txNow = nowFn();

      // Conditional write lock directly on IdempotencyRecord (mutual exclusion with booking commit!)
      const transitioned = await IdempotencyRecord.findOneAndUpdate(
        {
          key: cleanKey,
          recoveryTokenHash,
          status: { $in: ['initialized', 'in_progress'] },
          expiresAt: { $gt: txNow },
        },
        {
          $set: {
            status: 'abandoned',
            abandonedAt: txNow,
            leaseExpiresAt: new Date(0),
          },
          $inc: { leaseVersion: 1 },
        },
        { session, returnDocument: 'after' },
      ).lean();

      if (transitioned) {
        await AbandonedIdempotencyKey.updateOne(
          { key: cleanKey },
          {
            $setOnInsert: {
              key: cleanKey,
              recoveryTokenHash,
              abandonedAt: txNow,
            },
          },
          { upsert: true, session },
        );
        outcome = {
          status: 'abandoned',
          message: 'Enquiry submission safely abandoned. You may now start a new enquiry.',
        };
        return;
      }

      // Conditional update matched 0 docs; inspect safely inside transaction
      const [marker, current] = await Promise.all([
        AbandonedIdempotencyKey.findOne({ key: cleanKey }).select('+recoveryTokenHash').session(session).lean(),
        IdempotencyRecord.findOne({ key: cleanKey }).select('+recoveryTokenHash').session(session).lean(),
      ]);

      if (!current) {
        if (marker) {
          if (!verifyTokenHash(cleanToken, marker.recoveryTokenHash)) {
            throw createIdempotencyError(403, 'INVALID_RECOVERY_TOKEN', 'Invalid recovery authorization token.');
          }
          outcome = {
            status: 'abandoned',
            message: 'Enquiry submission already abandoned.',
          };
          return;
        }

        const bookingExists = await Booking.exists({ idempotencyKey: cleanKey }).session(session);
        if (bookingExists) {
          throw createIdempotencyError(
            409,
            'IDEMPOTENCY_KEY_EXPIRED',
            'The 7-day idempotent recovery window for this session has expired.',
          );
        }

        throw createIdempotencyError(
          404,
          'IDEMPOTENCY_SESSION_NOT_FOUND',
          'Submission session not found. Cannot abandon an unregistered key.',
        );
      }

      if (!verifyTokenHash(cleanToken, current.recoveryTokenHash)) {
        throw createIdempotencyError(
          403,
          'INVALID_RECOVERY_TOKEN',
          'Invalid recovery authorization token.',
        );
      }

      if (current.expiresAt && new Date(current.expiresAt).getTime() <= txNow.getTime()) {
        throw createIdempotencyError(
          409,
          'IDEMPOTENCY_KEY_EXPIRED',
          'The 7-day idempotent recovery window for this session has expired.',
        );
      }

      if (current.status === 'abandoned') {
        await AbandonedIdempotencyKey.updateOne(
          { key: cleanKey },
          {
            $setOnInsert: {
              key: cleanKey,
              recoveryTokenHash,
              abandonedAt: current.abandonedAt || txNow,
            },
          },
          { upsert: true, session },
        );
        outcome = {
          status: 'abandoned',
          message: 'Enquiry submission already abandoned.',
        };
        return;
      }

      if (current.status === 'completed') {
        const existingBooking = await verifyCompletedBookingOrFail(cleanKey, Booking, session);
        outcome = {
          status: 'already_completed',
          bookingId: existingBooking.bookingId,
          message: `Your booking enquiry was already recorded under reference ${existingBooking.bookingId} before cancellation.`,
        };
        return;
      }

      throw createIdempotencyError(
        409,
        'IDEMPOTENCY_IN_FLIGHT',
        'Unable to abandon session right now. Please retry shortly.',
      );
    });

    return outcome;
  } catch (error) {
    if (error?.status) {
      throw error;
    }
    // Handles UnknownTransactionCommitResult exhaustion or E11000 races safely
    return reconcileOutsideSession();
  } finally {
    await session.endSession();
  }
}

/**
 * Acquires or validates an execution lease prior to booking transaction commit.
 * Handles initialized -> in_progress, replay on completed, fingerprint mismatch (422),
 * in-flight collision (409), expired lease takeover, and abandoned / expired states.
 */
export async function acquireBookingLease({
  key,
  recoveryToken,
  requestFingerprint,
  workerId = `worker_${crypto.randomUUID()}`,
  nowFn = () => new Date(),
  secretRegistry = null,
  models = {},
}) {
  if (!isValidUuidV4(key)) {
    throw createIdempotencyError(
      400,
      'INVALID_IDEMPOTENCY_KEY',
      'A valid UUID v4 Idempotency-Key header is required.',
    );
  }
  if (!recoveryToken) {
    throw createIdempotencyError(
      401,
      'RECOVERY_TOKEN_REQUIRED',
      'X-Recovery-Token authorization header is required.',
    );
  }
  if (!isValidRecoveryToken(recoveryToken)) {
    throw createIdempotencyError(
      403,
      'INVALID_RECOVERY_TOKEN',
      'Invalid X-Recovery-Token authorization header.',
    );
  }

  const { IdempotencyRecord, AbandonedIdempotencyKey, Booking } = getDefaultModels(models);
  const cleanKey = key.trim().toLowerCase();
  const cleanToken = recoveryToken.trim();
  const recoveryTokenHash = hashToken(cleanToken);

  const abandonedMarker = await AbandonedIdempotencyKey.findOne({ key: cleanKey })
    .select('+recoveryTokenHash')
    .lean();
  if (abandonedMarker) {
    if (!verifyTokenHash(cleanToken, abandonedMarker.recoveryTokenHash)) {
      throw createIdempotencyError(403, 'INVALID_RECOVERY_TOKEN', 'Invalid recovery authorization token.');
    }
    throw createIdempotencyError(
      409,
      'IDEMPOTENCY_KEY_ABANDONED',
      'This enquiry submission was explicitly abandoned. Please start a new enquiry.',
    );
  }

  const now = nowFn();
  // Fast atomic claim from 'initialized' -> 'in_progress'
  const claimedInit = await IdempotencyRecord.findOneAndUpdate(
    {
      key: cleanKey,
      recoveryTokenHash,
      status: 'initialized',
      expiresAt: { $gt: now },
    },
    {
      $set: {
        status: 'in_progress',
        requestFingerprint,
        leaseOwner: workerId,
        leaseExpiresAt: new Date(now.getTime() + LEASE_DURATION_MS),
      },
      $inc: { leaseVersion: 1 },
    },
    { returnDocument: 'after' },
  ).lean();

  if (claimedInit) {
    return {
      action: 'proceed',
      activeLease: claimedInit,
      recoveryTokenHash,
    };
  }

  // Otherwise inspect existing record
  const existing = await IdempotencyRecord.findOne({ key: cleanKey })
    .select('+recoveryTokenHash')
    .lean();

  if (!existing) {
    const bookingExists = await Booking.exists({ idempotencyKey: cleanKey });
    if (bookingExists) {
      throw createIdempotencyError(
        409,
        'IDEMPOTENCY_KEY_EXPIRED',
        'The 7-day idempotent recovery window for this session has expired.',
      );
    }
    throw createIdempotencyError(
      409,
      'SUBMISSION_SESSION_INVALID',
      'Submission session not found or not initialized. Please refresh and try again.',
    );
  }

  if (!verifyTokenHash(cleanToken, existing.recoveryTokenHash)) {
    throw createIdempotencyError(
      403,
      'INVALID_RECOVERY_TOKEN',
      'Invalid recovery authorization token.',
    );
  }

  if (existing.expiresAt && new Date(existing.expiresAt).getTime() <= now.getTime()) {
    throw createIdempotencyError(
      409,
      'IDEMPOTENCY_KEY_EXPIRED',
      'The 7-day idempotent recovery window for this session has expired.',
    );
  }

  if (existing.status === 'abandoned') {
    throw createIdempotencyError(
      409,
      'IDEMPOTENCY_KEY_ABANDONED',
      'This enquiry submission was explicitly abandoned. Please start a new enquiry.',
    );
  }

  if (existing.requestFingerprint && existing.requestFingerprint !== requestFingerprint) {
    throw createIdempotencyError(
      422,
      'IDEMPOTENCY_PAYLOAD_MISMATCH',
      'The idempotency key was previously used with different booking enquiry details. Please start a fresh enquiry for modified details.',
    );
  }

  if (existing.status === 'completed') {
    const booking = await verifyCompletedBookingOrFail(cleanKey, Booking);
    const { token: receiptToken } = deriveVersionedReceiptToken({
      bookingId: booking.bookingId,
      idempotencyKey: cleanKey,
      version: booking.receiptTokenVersion || existing.tokenVersion || 'v1',
      secretRegistry,
    });
    return {
      action: 'replay',
      booking,
      receiptToken,
    };
  }

  if (existing.status === 'in_progress') {
    if (existing.leaseExpiresAt && new Date(existing.leaseExpiresAt).getTime() > now.getTime()) {
      throw createIdempotencyError(
        409,
        'IDEMPOTENCY_IN_FLIGHT',
        'Your booking enquiry is currently being processed. Please wait a moment.',
        { retryAfter: 2 },
      );
    }

    // Expired lease: attempt atomic conditional takeover
    const takenOver = await IdempotencyRecord.findOneAndUpdate(
      {
        key: cleanKey,
        recoveryTokenHash,
        status: 'in_progress',
        leaseVersion: existing.leaseVersion,
        leaseExpiresAt: { $lte: now },
        expiresAt: { $gt: now },
      },
      {
        $set: {
          leaseOwner: workerId,
          leaseExpiresAt: new Date(now.getTime() + LEASE_DURATION_MS),
        },
        $inc: { leaseVersion: 1 },
      },
      { returnDocument: 'after' },
    ).lean();

    if (!takenOver) {
      throw createIdempotencyError(
        409,
        'IDEMPOTENCY_IN_FLIGHT',
        'Your booking enquiry is currently being processed. Please wait a moment.',
        { retryAfter: 2 },
      );
    }

    return {
      action: 'proceed',
      activeLease: takenOver,
      recoveryTokenHash,
    };
  }

  throw createIdempotencyError(
    409,
    'IDEMPOTENCY_IN_FLIGHT',
    'Unable to process booking request right now.',
  );
}

/**
 * Commits Booking + IdempotencyRecord transition atomically inside a MongoDB transaction
 * following the exact mandatory 8-step ordering:
 * 1. Recalculate current time inside every callback execution.
 * 2. Conditionally acquire write lock on IdempotencyRecord while status stays 'in_progress'.
 * 3. Verify lease owner, lease version, recovery-token hash, and valid lease expiry.
 * 4. Check permanent AbandonedIdempotencyKey marker inside transaction.
 * 5. Insert permanent Booking document.
 * 6. Update IdempotencyRecord with booking reference & safe response metadata.
 * 7. Transition IdempotencyRecord.status to 'completed' ONLY after Booking insert succeeds (matching exactly 1 record).
 * 8. Commit both documents atomically.
 */
export async function commitBookingWithTransaction({
  idempotencyKey,
  recoveryTokenHash,
  activeLease,
  buildBookingDocument,
  buildOutboxJobs = null,
  formatSafeReceiptPayload,
  tokenVersion = 'v1',
  nowFn = () => new Date(),
  secretRegistry = null,
  models = {},
}) {
  const { mongoose, IdempotencyRecord, AbandonedIdempotencyKey, Booking, EmailOutbox } =
    getDefaultModels(models);
  const cleanKey = idempotencyKey.trim().toLowerCase();

  let committedBooking = null;
  let receiptToken = null;
  let idempotentReplay = false;

  const session = await mongoose.startSession();

  const reconcileAfterUncertainCommit = async (originalError) => {
    try {
      const [rec, marker, existingBooking] = await Promise.all([
        IdempotencyRecord.findOne({ key: cleanKey }).select('+recoveryTokenHash').lean(),
        AbandonedIdempotencyKey.findOne({ key: cleanKey }).lean(),
        Booking.findOne({ idempotencyKey: cleanKey }).lean(),
      ]);

      if (rec?.status === 'completed') {
        if (!existingBooking) {
          throw createIdempotencyError(
            500,
            'INTEGRITY_FAILURE_MISSING_BOOKING',
            'Booking integrity check failed after commit reconciliation.',
          );
        }
        const derived = deriveVersionedReceiptToken({
          bookingId: existingBooking.bookingId,
          idempotencyKey: cleanKey,
          version: existingBooking.receiptTokenVersion || rec.tokenVersion || tokenVersion,
          secretRegistry,
        });
        return {
          booking: existingBooking,
          receiptToken: derived.token,
          idempotentReplay: true,
        };
      }

      if (rec?.status === 'abandoned' || marker) {
        throw createIdempotencyError(
          409,
          'IDEMPOTENCY_KEY_ABANDONED',
          'This enquiry submission was explicitly abandoned.',
        );
      }

      if (originalError?.name === 'ValidationError') {
        throw originalError;
      }

      throw createIdempotencyError(
        503,
        'TRANSACTION_OUTCOME_UNCERTAIN',
        'Unable to confirm booking submission status right now. Please retry shortly.',
        { retryAfter: 3 },
      );
    } catch (reconcileError) {
      if (reconcileError?.status || reconcileError?.name === 'ValidationError') {
        throw reconcileError;
      }
      throw createIdempotencyError(
        503,
        'TRANSACTION_OUTCOME_UNCERTAIN',
        'Database connection interrupted while verifying booking status. Please retry shortly.',
        { retryAfter: 3 },
      );
    }
  };

  try {
    await session.withTransaction(async () => {
      // Step 1: Recalculate current time inside every callback execution
      const txNow = nowFn();

      // Step 2 & 3: Conditionally acquire write lock on IdempotencyRecord while status stays 'in_progress'
      const lockedRecord = await IdempotencyRecord.findOneAndUpdate(
        {
          key: cleanKey,
          recoveryTokenHash,
          status: 'in_progress',
          leaseOwner: activeLease.leaseOwner,
          leaseVersion: activeLease.leaseVersion,
          leaseExpiresAt: { $gt: txNow },
        },
        {
          $set: { updatedAt: txNow },
        },
        { session, returnDocument: 'after' },
      ).lean();

      if (!lockedRecord) {
        const current = await IdempotencyRecord.findOne({ key: cleanKey })
          .select('+recoveryTokenHash')
          .session(session)
          .lean();

        if (current?.status === 'completed') {
          const existingBooking = await verifyCompletedBookingOrFail(cleanKey, Booking, session);
          const derived = deriveVersionedReceiptToken({
            bookingId: existingBooking.bookingId,
            idempotencyKey: cleanKey,
            version: existingBooking.receiptTokenVersion || current.tokenVersion || tokenVersion,
            secretRegistry,
          });
          committedBooking = existingBooking;
          receiptToken = derived.token;
          idempotentReplay = true;
          return;
        }

        if (current?.status === 'abandoned') {
          throw createIdempotencyError(
            409,
            'IDEMPOTENCY_KEY_ABANDONED',
            'This enquiry submission was explicitly abandoned.',
          );
        }

        throw createIdempotencyError(
          409,
          'LEASE_REVOKED_OR_EXPIRED',
          'Booking processing lease expired or was superseded. Please retry.',
        );
      }

      // Step 4: Check permanent abandoned-key marker inside transaction
      const abandonedExists = await AbandonedIdempotencyKey.exists({ key: cleanKey }).session(
        session,
      );
      if (abandonedExists) {
        throw createIdempotencyError(
          409,
          'IDEMPOTENCY_KEY_ABANDONED',
          'This enquiry submission was explicitly abandoned.',
        );
      }

      // Prepare Booking payload and deterministic receipt token
      const { docData, derivedToken } = await buildBookingDocument({
        idempotencyKey: cleanKey,
        session,
      });

      // Step 5: Insert permanent Booking document
      const createdDocs = await Booking.create([docData], { session });
      const createdBooking = Array.isArray(createdDocs) ? createdDocs[0] : createdDocs;
      if (!createdBooking) {
        throw new Error('BOOKING_INSERT_FAILED');
      }

      // Step 5b: Create durable EmailOutbox jobs atomically in the same transaction
      if (typeof buildOutboxJobs === 'function') {
        const outboxDocs = await buildOutboxJobs({
          booking: createdBooking,
          now: txNow,
          session,
        });
        if (Array.isArray(outboxDocs) && outboxDocs.length > 0) {
          await EmailOutbox.create(outboxDocs, { session, ordered: true });
        }
      }

      const safePayload = formatSafeReceiptPayload(createdBooking);

      // Step 6 & 7: Update metadata + transition to 'completed' ONLY after Booking insert succeeds
      const finalUpdate = await IdempotencyRecord.updateOne(
        {
          key: cleanKey,
          recoveryTokenHash,
          status: 'in_progress',
          leaseOwner: activeLease.leaseOwner,
          leaseVersion: activeLease.leaseVersion,
        },
        {
          $set: {
            status: 'completed',
            bookingId: createdBooking.bookingId,
            tokenVersion: derivedToken.version,
            responsePayload: safePayload,
            completedAt: txNow,
          },
        },
        { session },
      );

      if (!finalUpdate || finalUpdate.matchedCount !== 1 || finalUpdate.modifiedCount !== 1) {
        throw createIdempotencyError(
          500,
          'IDEMPOTENCY_FINAL_UPDATE_MISMATCH',
          'Failed to finalize idempotency record atomically.',
        );
      }

      committedBooking = createdBooking;
      receiptToken = derivedToken.token;
      idempotentReplay = false;
    });

    return {
      booking: committedBooking,
      receiptToken,
      idempotentReplay,
    };
  } catch (error) {
    if (
      error?.code === 'IDEMPOTENCY_KEY_ABANDONED' ||
      error?.code === 'LEASE_REVOKED_OR_EXPIRED' ||
      error?.code === 'INTEGRITY_FAILURE_MISSING_BOOKING' ||
      error?.code === 'IDEMPOTENCY_FINAL_UPDATE_MISMATCH'
    ) {
      throw error;
    }
    return reconcileAfterUncertainCommit(error);
  } finally {
    await session.endSession();
  }
}
