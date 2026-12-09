import mongoose from 'mongoose';

export const IDEMPOTENCY_STATUSES = [
  'initialized',
  'in_progress',
  'completed',
  'abandoned',
];

const idempotencyRecordSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, trim: true },
    initRequestId: { type: String, required: true, trim: true },
    recoveryTokenHash: { type: String, required: true, select: false },
    requestFingerprint: { type: String, default: null },
    status: {
      type: String,
      enum: IDEMPOTENCY_STATUSES,
      default: 'initialized',
      required: true,
    },
    leaseOwner: { type: String, default: null },
    leaseVersion: { type: Number, default: 0 },
    leaseExpiresAt: { type: Date, default: null },
    bookingId: { type: String, default: null },
    tokenVersion: { type: String, default: 'v1' },
    responsePayload: { type: mongoose.Schema.Types.Mixed, default: null },
    completedAt: { type: Date, default: null },
    abandonedAt: { type: Date, default: null },
    expiresAt: { type: Date, required: true },
  },
  {
    timestamps: true,
    collection: 'idempotency_records',
  },
);

idempotencyRecordSchema.index(
  { key: 1 },
  { unique: true, name: 'idx_idempotency_key_unique' },
);
idempotencyRecordSchema.index(
  { initRequestId: 1 },
  { unique: true, name: 'idx_idempotency_init_request_unique' },
);
idempotencyRecordSchema.index(
  { expiresAt: 1 },
  { expireAfterSeconds: 0, name: 'idx_idempotency_expires_ttl' },
);

const IdempotencyRecord = mongoose.model('IdempotencyRecord', idempotencyRecordSchema);
export default IdempotencyRecord;
