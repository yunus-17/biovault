import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import {
  anonymizeAdminCustomer,
  deleteAdminCustomer,
  exportAdminCustomers,
  getAdminCustomers,
  getAdminCustomerById,
} from '../controllers/adminCustomer.controller.js';
import { requireSuperAdmin } from '../middleware/requireAdminAuth.js';

const adminCustomerMutateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: {
      code: 'RATE_LIMIT_EXCEEDED',
      message: 'Too many customer mutation requests. Please wait a few minutes.',
    },
  },
});

const adminCustomerRouter = Router();

// GET /api/admin/customers - Paginated customer directory with search and filters
adminCustomerRouter.get('/', getAdminCustomers);

// GET /api/admin/customers/export - Export matching customers as CSV or XLSX (must be before /:customerId)
adminCustomerRouter.get('/export', exportAdminCustomers);

// GET /api/admin/customers/:customerId - Customer profile and interaction dossier by SHA-256 hash
adminCustomerRouter.get('/:customerId', getAdminCustomerById);

// POST /api/admin/customers/:customerId/anonymize - Superadmin PII anonymization preserving business history
adminCustomerRouter.post('/:customerId/anonymize', adminCustomerMutateLimiter, requireSuperAdmin, anonymizeAdminCustomer);

// DELETE /api/admin/customers/:customerId - Referentially safe superadmin delete (blocked if bookings/enquiries exist)
adminCustomerRouter.delete('/:customerId', adminCustomerMutateLimiter, requireSuperAdmin, deleteAdminCustomer);

export default adminCustomerRouter;
