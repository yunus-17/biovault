import { createImageUploadMiddleware } from './uploadImageFactory.js';
import { validateImageMagicBytes } from '../services/storage/imageProcessor.js';

export { validateImageMagicBytes };

/**
 * Middleware wrapper for service image upload with MIME, magic-byte, dimension,
 * optimization, and persistent Supabase/local storage dispatch.
 */
export const handleServiceImageUpload = createImageUploadMiddleware({
  folder: 'services',
  filenamePrefix: 'svc',
  attachProperty: 'uploadedImage',
  diskErrorCode: 'SERVICE_STORAGE_UPLOAD_ERROR',
});
