import mongoose from 'mongoose';

export const ENQUIRY_STATUSES = ['new', 'read', 'in_progress', 'resolved'];

// Enquiry schema – stores contact form submissions and internal management fields.
const enquirySchema = new mongoose.Schema(
  {
    enquiryReference: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    fullName: {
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
    institution: {
      type: String,
      trim: true,
      default: '',
      maxlength: [160, 'Institution/organisation cannot exceed 160 characters.'],
    },
    subject: {
      type: String,
      required: [true, 'Subject is required.'],
      trim: true,
      maxlength: [200, 'Subject cannot exceed 200 characters.'],
    },
    message: {
      type: String,
      required: [true, 'Message is required.'],
      trim: true,
      maxlength: [5000, 'Message cannot exceed 5000 characters.'],
    },

    // Administrative status and workflow tracking
    status: {
      type: String,
      enum: {
        values: ENQUIRY_STATUSES,
        message: 'Invalid enquiry status.',
      },
      default: 'new',
    },
    readAt: {
      type: Date,
      default: null,
    },
    resolvedAt: {
      type: Date,
      default: null,
    },
    statusUpdatedAt: {
      type: Date,
      default: null,
    },
    statusUpdatedBy: {
      type: String,
      trim: true,
      default: '',
      maxlength: 60,
    },

    // Internal admin notes (strictly private; never exposed to customer or public APIs)
    adminNotes: {
      type: String,
      trim: true,
      default: '',
      maxlength: 3000,
    },

    // Notification tracking fields
    notificationStatus: {
      type: String,
      enum: ['not_configured', 'pending', 'sent', 'failed', 'skipped'],
      default: 'not_configured',
    },
    notificationSentAt: {
      type: Date,
      default: null,
    },
    notificationErrorCode: {
      type: String,
      trim: true,
      default: '',
      maxlength: 64,
    },

    // Privacy / anonymization metadata
    isAnonymized: {
      type: Boolean,
      default: false,
    },
    anonymizedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true },
);

enquirySchema.index({ status: 1, createdAt: -1 });
enquirySchema.index({ email: 1, createdAt: -1 });

const Enquiry = mongoose.model('Enquiry', enquirySchema);
export default Enquiry;
