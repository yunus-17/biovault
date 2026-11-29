import crypto from 'crypto';
import multer from 'multer';
import { validateImageMagicBytes } from './uploadServiceImage.js';
import { uploadGalleryBuffer } from '../services/storage/galleryStorage.js';

// 5 MB max file size
const MAX_FILE_SIZE = 5 * 1024 * 1024;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_FILE_SIZE,
  },
  fileFilter: (_req, file, cb) => {
    const allowedDeclaredMimes = ['image/jpeg', 'image/png', 'image/webp', 'image/jpg'];
    if (!allowedDeclaredMimes.includes((file.mimetype || '').toLowerCase())) {
      const err = new Error('Invalid file format. Only JPEG, PNG, and WebP images are permitted.');
      err.code = 'INVALID_IMAGE_FORMAT';
      return cb(err, false);
    }
    cb(null, true);
  },
});

/**
 * Middleware wrapper for gallery image upload:
 * - Enforces 5 MB max file size
 * - Validates declared MIME + actual binary magic bytes (JPEG, PNG, WebP)
 * - Generates collision-resistant filename (gal_<timestamp>_<hex>.<ext>)
 * - Uploads buffer via modular galleryStorage adapter (Supabase or local fallback)
 */
export function handleGalleryImageUpload(request, response, next) {
  upload.single('image')(request, response, async (err) => {
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return response.status(400).json({
          error: {
            message: 'Image file size exceeds the 5 MB maximum limit.',
            code: 'FILE_TOO_LARGE',
          },
        });
      }
      return response.status(400).json({
        error: {
          message: err.message || 'File upload failed.',
          code: err.code || 'UPLOAD_ERROR',
        },
      });
    }

    if (!request.file) {
      return response.status(400).json({
        error: {
          message: 'No image file was uploaded.',
          code: 'NO_FILE_UPLOADED',
        },
      });
    }

    // Binary file-signature (magic bytes) validation
    const detected = validateImageMagicBytes(request.file.buffer);
    if (!detected) {
      return response.status(400).json({
        error: {
          message:
            'Security validation failed: The uploaded file content does not match genuine JPEG, PNG, or WebP image data.',
          code: 'INVALID_FILE_SIGNATURE',
        },
      });
    }

    try {
      const uniqueSuffix = `${Date.now()}_${crypto.randomBytes(8).toString('hex')}`;
      const safeFilename = `gal_${uniqueSuffix}${detected.ext}`;

      const stored = await uploadGalleryBuffer({
        buffer: request.file.buffer,
        filename: safeFilename,
        mimeType: detected.mime,
      });

      request.uploadedGalleryImage = {
        filename: safeFilename,
        imageUrl: stored.imageUrl,
        storageProvider: stored.storageProvider,
        storageKey: stored.storageKey,
        mimeType: detected.mime,
        fileSize: request.file.size,
      };

      return next();
    } catch (uploadError) {
      console.error('[uploadGalleryImage] Storage upload error:', uploadError?.message || uploadError);
      return response.status(500).json({
        error: {
          message: uploadError?.message || 'Failed to save uploaded image to storage.',
          code: uploadError?.code || 'STORAGE_UPLOAD_ERROR',
        },
      });
    }
  });
}
