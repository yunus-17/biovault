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
    bookingId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    customerName: {
      type: String,
      required: [true, 'Full name is required.'],
      trim: true,
      maxlength: [120, 'Full name cannot exceed 120 characters.'],
    },
    email: {
      type: String,
      required: [true, 'Email address is required.'],
      trim: true,
      lowercase: true,
      maxlength: [160, 'Email address cannot exceed 160 characters.'],
    },
    phone: {
      type: String,
      required: [true, 'Phone number is required.'],
      trim: true,
      maxlength: [30, 'Phone number cannot exceed 30 characters.'],
    },
    organisation: {
      type: String,
      trim: true,
      default: '',
      maxlength: [160, 'Institution/organisation cannot exceed 160 characters.'],
    },
    location: {
      type: String,
      trim: true,
      default: '',
      maxlength: [200, 'Location cannot exceed 200 characters.'],
    },
    serviceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Service',
      required: true,
    },
    serviceNameSnapshot: {
      type: String,
      required: true,
      trim: true,
    },
    serviceSlug: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
    },
    sampleType: {
      type: String,
      required: [true, 'Sample type is required.'],
      trim: true,
      maxlength: [120, 'Sample type cannot exceed 120 characters.'],
    },
    sampleDescription: {
      type: String,
      trim: true,
      default: '',
      maxlength: [1000, 'Sample description cannot exceed 1000 characters.'],
    },
    quantity: {
      type: Number,
      required: [true, 'Quantity is required.'],
      min: [1, 'Quantity must be at least 1.'],
      max: [10000, 'Quantity cannot exceed 10000.'],
    },
    additionalRequirements: {
      type: String,
      trim: true,
      default: '',
      maxlength: [1500, 'Additional requirements cannot exceed 1500 characters.'],
    },
    preferredDate: {
      type: Date,
      default: null,
    },
    emailConsent: {
      type: Boolean,
      default: false,
    },
    whatsappConsent: {
      type: Boolean,
      default: false,
    },
    status: {
      type: String,
      enum: BOOKING_STATUSES,
      default: 'pending',
    },
    emailNotificationStatus: {
      type: String,
      enum: NOTIFICATION_STATUSES,
      default: 'not_configured',
    },
    internalNotificationStatus: {
      type: String,
      enum: NOTIFICATION_STATUSES,
      default: 'not_configured',
    },
    whatsappNotificationStatus: {
      type: String,
      enum: NOTIFICATION_STATUSES,
      default: 'not_configured',
    },
    receiptTokenHash: {
      type: String,
      required: true,
      select: false,
    },
    receiptTokenExpiresAt: {
      type: Date,
      required: true,
    },
  },
  {
    timestamps: true,
  },
);

bookingSchema.index({ email: 1, createdAt: -1 });
bookingSchema.index({ status: 1, createdAt: -1 });
bookingSchema.index({ serviceId: 1, createdAt: -1 });

const Booking = mongoose.model('Booking', bookingSchema);

export default Booking;
