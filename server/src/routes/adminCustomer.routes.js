import { Router } from 'express';
import { getAdminCustomers, getAdminCustomerById } from '../controllers/adminCustomer.controller.js';

const adminCustomerRouter = Router();

// GET /api/admin/customers - Paginated customer directory with search and filters
adminCustomerRouter.get('/', getAdminCustomers);

// GET /api/admin/customers/:customerId - Customer profile and interaction dossier by SHA-256 hash
adminCustomerRouter.get('/:customerId', getAdminCustomerById);

export default adminCustomerRouter;
