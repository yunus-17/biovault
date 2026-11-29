import { Router } from 'express';
import { listAdminAuditLogs } from '../controllers/adminAudit.controller.js';

const adminAuditRouter = Router();

// Append-only: read-only GET endpoint only (no PUT, PATCH, or DELETE)
adminAuditRouter.get('/', listAdminAuditLogs);

export default adminAuditRouter;
