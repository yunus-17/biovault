import mongoose from 'mongoose';

export const NOTIFICATION_STATUSES = [
  'not_configured',
  'pending',
  'sent',
  'failed',
  'skipped',
];

export const BOOKING_STATUSES = ['pending', 'reviewed', 'confirmed', 'cancelled'];

const bookingSchema = new mongoose.Schema(
  {
    // Core fields
    bookingId: { type: String, required: true, unique: true, trim: true },
    customerName: { type: String, required: [true, 'Full name is required.'], trim: true, maxlength: [120, 'Full name cannot exceed 120 characters.'] },
    email: { type: String, required: [true, 'Email address is required.'], trim: true, lowercase: true, maxlength: [160, 'Email address cannot exceed 160 characters.'] },
    phone: { type: String, required: [true, 'Phone number is required.'], trim: true, maxlength: [30, 'Phone number cannot exceed 30 characters.'] },
    organisation: { type: String, trim: true, default: '', maxlength: [160, 'Institution/organisation cannot exceed 160 characters.'] },
    location: { type: String, trim: true, default: '', maxlength: [200, 'Location cannot exceed 200 characters.'] },

    // Multi‑service snapshot
    services: {
      type: [
        new mongoose.Schema(
          {
            serviceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Service', required: true },
            serviceNameSnapshot: { type: String, required: true, trim: true },
            serviceSlug: { type: String, required: true, trim: true, lowercase: true },
            quantity: { type: Number, required: true, min: 1, max: 10000 },
            unitPriceSnapshot: { type: Number, required: true },
            lineTotal: { type: Number, required: true },
            priceStatus: { type: String, enum: ['confirmed', 'indicative', 'quote_only'], required: true },
          },
          { _id: false },
        ),
      ],
      default: undefined, // undefined so old docs without the field are still valid
    },

    // Backward‑compatible single‑service fields (optional for old records)
    serviceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Service' },
    serviceNameSnapshot: { type: String, trim: true },
    serviceSlug: { type: String, trim: true, lowercase: true },

    sampleType: { type: String, required: [true, 'Sample type is required.'], trim: true, maxlength: [120, 'Sample type cannot exceed 120 characters.'] },
    sampleDescription: { type: String, trim: true, default: '', maxlength: [1000, 'Sample description cannot exceed 1000 characters.'] },
    // quantity kept for legacy single‑service records
    quantity: { type: Number, min: 1, max: 10000 },
    additionalRequirements: { type: String, trim: true, default: '', maxlength: [1500, 'Additional requirements cannot exceed 1500 characters.'] },
    preferredDate: { type: Date, default: null },
    emailConsent: { type: Boolean, default: false },
    whatsappConsent: { type: Boolean, default: false },

    // Pricing & quotation summary
    subtotal: { type: Number, default: 0 },
    taxAmount: { type: Number, default: 0 },
    estimatedTotal: { type: Number, default: 0 },
    currency: { type: String, default: 'INR', trim: true },
    quotationType: { type: String, enum: ['ESTIMATE'], default: 'ESTIMATE' },

    // Status & notifications
    status: { type: String, enum: BOOKING_STATUSES, default: 'pending' },
    emailNotificationStatus: { type: String, enum: NOTIFICATION_STATUSES, default: 'not_configured' },
    internalNotificationStatus: { type: String, enum: NOTIFICATION_STATUSES, default: 'not_configured' },
    whatsappNotificationStatus: { type: String, enum: NOTIFICATION_STATUSES, default: 'not_configured' },
    customerEmailSentAt: { type: Date, default: null },
    adminEmailSentAt: { type: Date, default: null },
    customerEmailErrorCode: { type: String, trim: true, default: '', maxlength: 64 },
    adminEmailErrorCode: { type: String, trim: true, default: '', maxlength: 64 },

    // Internal admin management (strictly internal; never exposed to customer or receipts)
    adminNotes: { type: String, trim: true, default: '', maxlength: 3000 },
    resolvedAt: { type: Date, default: null },
    statusUpdatedAt: { type: Date, default: null },
    statusUpdatedBy: { type: String, trim: true, default: '', maxlength: 60 },

    // Privacy / anonymization metadata (never deletes business history)
    isAnonymized: { type: Boolean, default: false },
    anonymizedAt: { type: Date, default: null },

    // Secure receipt token
    receiptTokenHash: { type: String, required: true, select: false },
    receiptTokenExpiresAt: { type: Date, required: true },
    receiptTokenVersion: { type: String, trim: true, default: 'v0' },
    // Persistent idempotency reference (sparse unique so legacy bookings remain unaffected)
    idempotencyKey: { type: String, trim: true, default: undefined },
    // Duplicate submission protection field (order‑independent key of services)
    duplicateKey: { type: String, index: true, sparse: true },
  },
  { timestamps: true },
);

bookingSchema.index({ email: 1, createdAt: -1 });
bookingSchema.index({ status: 1, createdAt: -1 });
bookingSchema.index({ serviceId: 1, createdAt: -1 });
bookingSchema.index(
  { idempotencyKey: 1 },
  { unique: true, sparse: true, name: 'idx_booking_idempotency_key_sparse' },
);

const Booking = mongoose.model('Booking', bookingSchema);
export default Booking;
