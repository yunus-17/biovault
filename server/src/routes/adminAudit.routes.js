import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import {
  bulkDeleteAdminAuditLogs,
  deleteAdminAuditLog,
  listAdminAuditLogs,
} from '../controllers/adminAudit.controller.js';
import { requireSuperAdmin } from '../middleware/requireAdminAuth.js';

const adminAuditDeleteLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: {
      code: 'RATE_LIMIT_EXCEEDED',
      message: 'Too many audit log deletion requests. Please wait a few minutes.',
    },
  },
});

const adminAuditRouter = Router();

// Read paginated audit log viewer
adminAuditRouter.get('/', listAdminAuditLogs);

// Superadmin controlled bulk cleanup of explicitly selected audit log entries (max 50)
adminAuditRouter.delete('/', adminAuditDeleteLimiter, requireSuperAdmin, bulkDeleteAdminAuditLogs);

// Superadmin controlled deletion of a single audit log entry
adminAuditRouter.delete('/:id', adminAuditDeleteLimiter, requireSuperAdmin, deleteAdminAuditLog);

export default adminAuditRouter;
