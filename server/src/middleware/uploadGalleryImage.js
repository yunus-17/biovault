import { createImageUploadMiddleware } from './uploadImageFactory.js';
import { uploadGalleryBuffer } from '../services/storage/galleryStorage.js';

/**
 * Middleware wrapper for gallery image upload:
 * - Enforces 5 MB max file size
 * - Validates declared MIME, magic bytes, pixel dimensions, and EXIF-safe optimization
 * - Generates collision-resistant filename (gal_<timestamp>_<hex>.<ext>)
 * - Uploads buffer via galleryStorage adapter (Supabase or local fallback)
 */
export const handleGalleryImageUpload = createImageUploadMiddleware({
  folder: 'gallery',
  filenamePrefix: 'gal',
  attachProperty: 'uploadedGalleryImage',
  diskErrorCode: 'STORAGE_UPLOAD_ERROR',
  uploadHandler: uploadGalleryBuffer,
});
