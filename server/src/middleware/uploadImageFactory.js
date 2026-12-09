import crypto from 'crypto';
import multer from 'multer';
import {
  ALLOWED_DECLARED_MIMES,
  MAX_IMAGE_FILE_SIZE_BYTES,
  validateAndOptimizeImage,
} from '../services/storage/imageProcessor.js';
import { uploadMediaBuffer } from '../services/storage/mediaStorage.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_IMAGE_FILE_SIZE_BYTES,
  },
  fileFilter: (_req, file, cb) => {
    const declared = (file.mimetype || '').toLowerCase();
    if (!ALLOWED_DECLARED_MIMES.includes(declared)) {
      const err = new Error('Invalid file format. Only JPEG, PNG, and WebP images are permitted.');
      err.code = 'INVALID_IMAGE_FORMAT';
      return cb(err, false);
    }
    cb(null, true);
  },
});

/**
 * Creates a hardened Multer upload middleware that enforces MIME allowlist,
 * 5 MB size cap, binary magic bytes, pixel/dimension ceiling via sharp,
 * EXIF stripping + compression, collision-resistant filename generation,
 * and persistent storage dispatch.
 */
export function createImageUploadMiddleware({
  folder,
  filenamePrefix,
  attachProperty,
  diskErrorCode = 'STORAGE_UPLOAD_ERROR',
  uploadHandler = null,
} = {}) {
  return function handleImageUpload(request, response, next) {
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

      let optimized;
      try {
        optimized = await validateAndOptimizeImage(request.file.buffer);
      } catch (validationError) {
        return response.status(validationError.status || 400).json({
          error: {
            message: validationError.message || 'Invalid image upload.',
            code: validationError.code || 'INVALID_IMAGE_CONTENT',
          },
        });
      }

      try {
        const uniqueSuffix = `${Date.now()}_${crypto.randomBytes(8).toString('hex')}`;
        const safeFilename = `${filenamePrefix}_${uniqueSuffix}${optimized.ext}`;

        const stored = uploadHandler
          ? await uploadHandler({
              buffer: optimized.buffer,
              filename: safeFilename,
              mimeType: optimized.mime,
            })
          : await uploadMediaBuffer({
              folder,
              buffer: optimized.buffer,
              filename: safeFilename,
              mimeType: optimized.mime,
            });

        request[attachProperty] = {
          filename: safeFilename,
          url: stored.imageUrl,
          imageUrl: stored.imageUrl,
          storageProvider: stored.storageProvider,
          storageKey: stored.storageKey,
          mimeType: optimized.mime,
          size: optimized.optimizedSize,
          fileSize: optimized.optimizedSize,
          originalSize: optimized.originalSize,
          width: optimized.width,
          height: optimized.height,
          originalName: request.file.originalname,
        };

        return next();
      } catch (uploadError) {
        console.error(`[upload:${folder}] Storage upload error:`, uploadError?.message || uploadError);
        return response.status(500).json({
          error: {
            message: uploadError?.message || 'Failed to save uploaded image to storage.',
            code: uploadError?.code || diskErrorCode,
          },
        });
      }
    });
  };
}
