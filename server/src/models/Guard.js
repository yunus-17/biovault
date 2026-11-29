import mongoose from 'mongoose';

// Guard collection for atomic duplicate‑submission protection
// A document lives at most 30 seconds (TTL) and is unique per email + duplicateKey.
const guardSchema = new mongoose.Schema({
  email: { type: String, required: true, trim: true, lowercase: true },
  duplicateKey: { type: String, required: true },
  // When this document expires, a new submission with the same key is allowed.
  expiresAt: { type: Date, required: true, index: { expires: 0 } },
}, { timestamps: false });

// Ensure only one active guard per email+duplicateKey at a time.
guardSchema.index({ email: 1, duplicateKey: 1 }, { unique: true });

const Guard = mongoose.model('Guard', guardSchema);
export default Guard;
