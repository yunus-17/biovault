import mongoose from 'mongoose';

/**
 * Minimal permanent marker for explicitly abandoned idempotency keys.
 * Prevents delayed POST requests from resurrecting an abandoned key after
 * the 7-day ordinary IdempotencyRecord TTL purge.
 * Contains strictly zero PII and zero plaintext tokens.
 */
const abandonedIdempotencyKeySchema = new mongoose.Schema(
  {
    key: { type: String, required: true, trim: true },
    recoveryTokenHash: { type: String, required: true, select: false },
    abandonedAt: { type: Date, required: true, default: Date.now },
  },
  {
    timestamps: false,
    versionKey: false,
    collection: 'abandoned_idempotency_keys',
  },
);

abandonedIdempotencyKeySchema.index(
  { key: 1 },
  { unique: true, name: 'idx_abandoned_key_unique' },
);

const AbandonedIdempotencyKey = mongoose.model(
  'AbandonedIdempotencyKey',
  abandonedIdempotencyKeySchema,
);
export default AbandonedIdempotencyKey;
