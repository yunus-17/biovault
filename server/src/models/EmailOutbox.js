import mongoose from 'mongoose';

export const OUTBOX_JOB_TYPES = [
  'booking_customer_confirmation',
  'booking_admin_notification',
  'enquiry_admin_notification',
];

export const OUTBOX_STATUSES = [
  'pending',
  'processing',
  'retry',
  'sent',
  'dead',
  'cancelled',
];

export const OUTBOX_RECIPIENT_ROLES = [
  'customer',
  'booking_admin',
  'enquiry_admin',
];

/**
 * Durable MongoDB outbox collection for transactional email delivery.
 * Avoids storing customer PII, enquiry messages, or full rendered HTML bodies;
 * emails and target recipients are resolved dynamically from permanent records.
 */
const emailOutboxSchema = new mongoose.Schema(
  {
    jobId: { type: String, required: true, trim: true },
    dedupeKey: { type: String, required: true, trim: true },
    jobType: {
      type: String,
      required: true,
      enum: OUTBOX_JOB_TYPES,
    },
    entityType: {
      type: String,
      required: true,
      enum: ['Booking', 'Enquiry'],
    },
    entityId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
    },
    entityReference: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },
    recipientRole: {
      type: String,
      required: true,
      enum: OUTBOX_RECIPIENT_ROLES,
    },
    status: {
      type: String,
      required: true,
      enum: OUTBOX_STATUSES,
      default: 'pending',
    },
    attemptCount: { type: Number, default: 0, min: 0 },
    maxAttempts: { type: Number, default: 8, min: 1, max: 20 },
    nextRetryAt: { type: Date, required: true, default: Date.now },
    expiresAt: { type: Date, required: true }, // Maximum job age (e.g. 72h); checked by worker, NOT TTL-deleted

    // Atomic worker leasing & fencing metadata
    leaseOwner: { type: String, default: null },
    leaseVersion: { type: Number, default: 0, min: 0 },
    leaseExpiresAt: { type: Date, default: null },

    // Provider outcome & sanitized error diagnostics
    provider: { type: String, trim: true, default: '', maxlength: 40 },
    providerMessageId: { type: String, trim: true, default: '', maxlength: 160 },
    lastErrorCode: { type: String, trim: true, default: '', maxlength: 64 },
    lastErrorMessage: { type: String, trim: true, default: '', maxlength: 500 },

    // Manual retry & audit metadata
    manualRetryCount: { type: Number, default: 0, min: 0 },
    lastManualRetryBy: { type: String, trim: true, default: '', maxlength: 60 },
    lastManualRetryAt: { type: Date, default: null },

    lastAttemptAt: { type: Date, default: null },
    sentAt: { type: Date, default: null },
    failedAt: { type: Date, default: null },
  },
  {
    timestamps: true,
    collection: 'email_outbox',
  },
);

emailOutboxSchema.index({ jobId: 1 }, { unique: true, name: 'idx_outbox_job_id_unique' });
emailOutboxSchema.index({ dedupeKey: 1 }, { unique: true, name: 'idx_outbox_dedupe_key_unique' });
emailOutboxSchema.index({ status: 1, nextRetryAt: 1 }, { name: 'idx_outbox_due_poll' });
emailOutboxSchema.index({ status: 1, leaseExpiresAt: 1 }, { name: 'idx_outbox_stale_lease' });
emailOutboxSchema.index({ entityType: 1, entityId: 1 }, { name: 'idx_outbox_entity_lookup' });

const EmailOutbox = mongoose.model('EmailOutbox', emailOutboxSchema);
export default EmailOutbox;
