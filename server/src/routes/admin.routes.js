import { Router } from 'express';
import { csrfProtection } from '../middleware/csrfProtection.js';
import { requireAdminAuth } from '../middleware/requireAdminAuth.js';
import adminAuthRouter from './adminAuth.routes.js';
import adminBookingRouter from './adminBooking.routes.js';
import adminEnquiryRouter from './adminEnquiry.routes.js';
import adminServiceRouter from './adminService.routes.js';
import adminCustomerRouter from './adminCustomer.routes.js';
import adminGalleryRouter from './adminGallery.routes.js';
import adminSettingsRouter from './adminSettings.routes.js';
import adminAuditRouter from './adminAudit.routes.js';
import adminDashboardRouter from './adminDashboard.routes.js';
import adminOutboxRouter from './adminOutbox.routes.js';

const adminRouter = Router();

// Apply CSRF protection across all state-changing admin endpoints
adminRouter.use(csrfProtection);

// Mount authentication endpoints at /api/admin/auth/*
adminRouter.use('/auth', adminAuthRouter);

// Mount booking management endpoints at /api/admin/bookings/*
adminRouter.use('/bookings', requireAdminAuth, adminBookingRouter);

// Mount enquiry management endpoints at /api/admin/enquiries/*
adminRouter.use('/enquiries', requireAdminAuth, adminEnquiryRouter);

// Mount service catalogue management endpoints at /api/admin/services/*
adminRouter.use('/services', requireAdminAuth, adminServiceRouter);

// Mount customer management endpoints at /api/admin/customers/*
adminRouter.use('/customers', requireAdminAuth, adminCustomerRouter);

// Mount gallery management endpoints at /api/admin/gallery/*
adminRouter.use('/gallery', requireAdminAuth, adminGalleryRouter);

// Mount admin settings endpoints at /api/admin/settings/*
adminRouter.use('/settings', requireAdminAuth, adminSettingsRouter);

// Mount read-only audit log endpoints at /api/admin/audit-logs/*
adminRouter.use('/audit-logs', requireAdminAuth, adminAuditRouter);

// Mount business overview dashboard endpoints at /api/admin/dashboard/*
adminRouter.use('/dashboard', requireAdminAuth, adminDashboardRouter);

// Mount email outbox monitoring & manual retry endpoints at /api/admin/email-outbox/*
adminRouter.use('/email-outbox', requireAdminAuth, adminOutboxRouter);

export default adminRouter;
