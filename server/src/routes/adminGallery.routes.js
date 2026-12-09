import { Router } from 'express';
import {
  createAdminGalleryItem,
  deleteAdminGalleryItem,
  getAdminGalleryItems,
  reorderAdminGalleryItems,
  toggleAdminGalleryStatus,
  updateAdminGalleryItem,
  uploadAdminGalleryImage,
  uploadAdminGalleryVideo,
} from '../controllers/adminGallery.controller.js';
import { handleGalleryImageUpload } from '../middleware/uploadGalleryImage.js';
import { handleGalleryVideoUpload } from '../middleware/uploadGalleryVideo.js';

const adminGalleryRouter = Router();

// Upload validated gallery image to configured storage
adminGalleryRouter.post('/upload', handleGalleryImageUpload, uploadAdminGalleryImage);

// Upload optional validated gallery video (MP4/WebM) to configured storage
adminGalleryRouter.post('/upload-video', handleGalleryVideoUpload, uploadAdminGalleryVideo);

// List gallery items with search, category, and active/inactive filters
adminGalleryRouter.get('/', getAdminGalleryItems);

// Create new gallery item
adminGalleryRouter.post('/', createAdminGalleryItem);

// Reorder gallery items (must come before /:id routes)
adminGalleryRouter.patch('/reorder', reorderAdminGalleryItems);

// Update existing gallery item metadata / image / optional video
adminGalleryRouter.put('/:id', updateAdminGalleryItem);

// Toggle active/inactive status
adminGalleryRouter.patch('/:id/status', toggleAdminGalleryStatus);

// Delete gallery item permanently and clean up stored media after DB deletion
adminGalleryRouter.delete('/:id', deleteAdminGalleryItem);

export default adminGalleryRouter;
