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
import { requireAdminAuth } from '../middleware/requireAdminAuth.js';

const serviceRouter = Router();

// Public read endpoints
serviceRouter.get('/', listPublicServices);
serviceRouter.get('/category/:category', getServicesByCategory);
serviceRouter.get('/id/:id', getPublicServiceById);
serviceRouter.get('/:slug', getPublicServiceBySlug);

// Admin-only write endpoints (protected by authorization middleware)
serviceRouter.post('/', requireAdminAuth, createService);
serviceRouter.put('/:id', requireAdminAuth, updateService);
serviceRouter.patch('/:id/status', requireAdminAuth, updateServiceStatus);
serviceRouter.delete('/:id', requireAdminAuth, deleteService);

export default serviceRouter;
