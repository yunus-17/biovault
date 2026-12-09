import { Router } from 'express';
import {
  createAdminService,
  deleteAdminService,
  getAdminServiceById,
  listAdminServices,
  reorderAdminServices,
  toggleAdminServiceStatus,
  updateAdminService,
  uploadServiceImage,
} from '../controllers/adminService.controller.js';
import { handleServiceImageUpload } from '../middleware/uploadServiceImage.js';

const adminServiceRouter = Router();

// Image upload endpoint (protected by session and CSRF on adminRouter)
adminServiceRouter.post('/upload', handleServiceImageUpload, uploadServiceImage);

// Reorder endpoint must be defined before /:id to prevent matching 'reorder' as an ID
adminServiceRouter.patch('/reorder', reorderAdminServices);

// Collection endpoints
adminServiceRouter.get('/', listAdminServices);
adminServiceRouter.post('/', createAdminService);

// Individual service endpoints
adminServiceRouter.get('/:id', getAdminServiceById);
adminServiceRouter.put('/:id', updateAdminService);
adminServiceRouter.patch('/:id', updateAdminService);
adminServiceRouter.patch('/:id/status', toggleAdminServiceStatus);
adminServiceRouter.delete('/:id', deleteAdminService);

export default adminServiceRouter;
