import { Router } from 'express';
import {
  createService,
  deleteService,
  getPublicServiceById,
  getPublicServiceBySlug,
  getServicesByCategory,
  listPublicServices,
  updateService,
  updateServiceStatus,
} from '../controllers/service.controller.js';
import { csrfProtection } from '../middleware/csrfProtection.js';
import { requireAdminAuth } from '../middleware/requireAdminAuth.js';

const serviceRouter = Router();

// Public read endpoints
serviceRouter.get('/', listPublicServices);
serviceRouter.get('/category/:category', getServicesByCategory);
serviceRouter.get('/id/:id', getPublicServiceById);
serviceRouter.get('/:slug', getPublicServiceBySlug);

// Admin-only write endpoints (protected by session authorization and CSRF validation)
serviceRouter.post('/', requireAdminAuth, csrfProtection, createService);
serviceRouter.put('/:id', requireAdminAuth, csrfProtection, updateService);
serviceRouter.patch('/:id/status', requireAdminAuth, csrfProtection, updateServiceStatus);
serviceRouter.delete('/:id', requireAdminAuth, csrfProtection, deleteService);

export default serviceRouter;
