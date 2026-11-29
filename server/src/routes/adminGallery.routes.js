import { Router } from 'express';
import {
  createAdminGalleryItem,
  getAdminGalleryItems,
  reorderAdminGalleryItems,
  toggleAdminGalleryStatus,
  updateAdminGalleryItem,
  uploadAdminGalleryImage,
} from '../controllers/adminGallery.controller.js';
import { handleGalleryImageUpload } from '../middleware/uploadGalleryImage.js';

const adminGalleryRouter = Router();

// Upload validated gallery image to configured storage
adminGalleryRouter.post('/upload', handleGalleryImageUpload, uploadAdminGalleryImage);

// List gallery items with search, category, and active/inactive filters
adminGalleryRouter.get('/', getAdminGalleryItems);

// Create new gallery item
adminGalleryRouter.post('/', createAdminGalleryItem);

// Reorder gallery items (must come before /:id routes)
adminGalleryRouter.patch('/reorder', reorderAdminGalleryItems);

// Update existing gallery item metadata / image
adminGalleryRouter.put('/:id', updateAdminGalleryItem);

// Toggle active/inactive status (no permanent DELETE endpoint)
adminGalleryRouter.patch('/:id/status', toggleAdminGalleryStatus);

export default adminGalleryRouter;
