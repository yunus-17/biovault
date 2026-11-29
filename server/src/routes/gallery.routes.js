import { Router } from 'express';
import { getPublicGalleryItems } from '../controllers/gallery.controller.js';

const galleryRouter = Router();

// GET /api/gallery - Public read-only active gallery items
galleryRouter.get('/', getPublicGalleryItems);

export default galleryRouter;
