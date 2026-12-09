import mongoose from 'mongoose';

export const AUDIT_ACTIONS = [
  'LOGIN',
  'LOGOUT',
  'LOGIN_FAILED',
  'BOOKING_STATUS_CHANGED',
  'BOOKING_NOTES_UPDATED',
  'ENQUIRY_AUTO_READ',
  'ENQUIRY_STATUS_CHANGED',
  'ENQUIRY_NOTES_UPDATED',
  'SERVICE_CREATED',
  'SERVICE_UPDATED',
  'SERVICE_STATUS_TOGGLED',
  'SERVICE_REORDERED',
  'SERVICE_IMAGE_UPLOADED',
  'SERVICE_DELETED',
  'GALLERY_IMAGE_UPLOADED',
  'GALLERY_VIDEO_UPLOADED',
  'GALLERY_ITEM_CREATED',
  'GALLERY_ITEM_UPDATED',
  'GALLERY_ITEM_DELETED',
  'GALLERY_STATUS_TOGGLED',
  'GALLERY_REORDERED',
  'SETTINGS_PASSWORD_CHANGED',
  'SETTINGS_SESSIONS_REVOKED',
  'BOOKING_EXPORTED',
  'ENQUIRY_EXPORTED',
  'CUSTOMER_EXPORTED',
  'CUSTOMER_ANONYMIZED',
  'CUSTOMER_DELETED',
  'CUSTOMER_DELETE_BLOCKED',
  'AUDIT_LOG_DELETED',
  'AUDIT_LOGS_BULK_DELETED',
  'EMAIL_OUTBOX_MANUAL_RETRY',
  'EMAIL_OUTBOX_FORCE_RETRY',
];

export const AUDIT_RESOURCE_TYPES = [
  'auth',
  'booking',
  'enquiry',
  'customer',
  'service',
  'gallery',
  'settings',
  'audit_log',
  'email_outbox',
];

const auditLogSchema = new mongoose.Schema(
  {
    adminId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AdminUser',
      default: null,
    },
    adminUsername: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 60,
    },
    action: {
      type: String,
      required: true,
      enum: AUDIT_ACTIONS,
    },
    resourceType: {
      type: String,
      required: true,
      enum: AUDIT_RESOURCE_TYPES,
      default: 'auth',
    },
    resourceId: {
      type: String,
      default: null,
      maxlength: 120,
    },
    summary: {
      type: String,
      required: true,
      trim: true,
      maxlength: 500,
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    ipAddress: {
      type: String,
      default: '',
      maxlength: 64,
    },
    userAgent: {
      type: String,
      default: '',
      maxlength: 300,
    },
    success: {
      type: Boolean,
      required: true,
      default: true,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
  },
);

// Query indexes (no TTL deletion index — retain records >= 365 days)
auditLogSchema.index({ createdAt: -1 });
auditLogSchema.index({ action: 1, createdAt: -1 });
auditLogSchema.index({ resourceType: 1, resourceId: 1, createdAt: -1 });
auditLogSchema.index({ adminId: 1, createdAt: -1 });

const AuditLog = mongoose.model('AuditLog', auditLogSchema);
export default AuditLog;
