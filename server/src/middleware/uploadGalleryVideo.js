import crypto from 'crypto';
import path from 'path';
import multer from 'multer';
import {
  ALLOWED_VIDEO_EXTENSIONS,
  ALLOWED_VIDEO_MIMES,
  MAX_VIDEO_FILE_SIZE_BYTES,
  validateVideoUpload,
} from '../services/storage/videoProcessor.js';
import { uploadGalleryVideoBuffer } from '../services/storage/galleryStorage.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_VIDEO_FILE_SIZE_BYTES,
  },
  fileFilter: (_req, file, cb) => {
    const declaredMime = String(file.mimetype || '').toLowerCase().trim();
    const ext = path.extname(String(file.originalname || '')).toLowerCase();

    if (!ALLOWED_VIDEO_MIMES.includes(declaredMime)) {
      const err = new Error('Invalid file format. Only MP4 and WebM videos are permitted.');
      err.code = 'INVALID_VIDEO_FORMAT';
      return cb(err, false);
    }

    if (!ALLOWED_VIDEO_EXTENSIONS.includes(ext)) {
      const err = new Error('Invalid file extension. Only .mp4 and .webm videos are permitted.');
      err.code = 'INVALID_VIDEO_EXTENSION';
      return cb(err, false);
    }

    return cb(null, true);
  },
});

/**
 * Creates a hardened Multer upload middleware for optional gallery videos (MP4/WebM, max 25 MB).
 */
export function createGalleryVideoUploadMiddleware({ uploadHandler = null } = {}) {
  return function handleGalleryVideoUploadMiddleware(request, response, next) {
    upload.single('video')(request, response, async (err) => {
      if (err) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          return response.status(400).json({
            error: {
              message: 'Video file size exceeds the 25 MB maximum limit.',
              code: 'FILE_TOO_LARGE',
            },
          });
        }
        return response.status(400).json({
          error: {
            message: err.message || 'Video upload failed.',
            code: err.code || 'UPLOAD_ERROR',
          },
        });
      }

      if (!request.file) {
        return response.status(400).json({
          error: {
            message: 'No video file was uploaded.',
            code: 'NO_FILE_UPLOADED',
          },
        });
      }

      let validated;
      try {
        validated = validateVideoUpload({
          buffer: request.file.buffer,
          originalName: request.file.originalname,
          declaredMime: request.file.mimetype,
        });
      } catch (validationError) {
        return response.status(validationError.status || 400).json({
          error: {
            message: validationError.message || 'Invalid video upload.',
            code: validationError.code || 'INVALID_VIDEO_CONTENT',
          },
        });
      }

      try {
        const uniqueSuffix = `${Date.now()}_${crypto.randomBytes(8).toString('hex')}`;
        const safeFilename = `gal_vid_${uniqueSuffix}${validated.ext}`;

        const stored = uploadHandler
          ? await uploadHandler({
              buffer: request.file.buffer,
              filename: safeFilename,
              mimeType: validated.mime,
            })
          : await uploadGalleryVideoBuffer({
              buffer: request.file.buffer,
              filename: safeFilename,
              mimeType: validated.mime,
            });

        request.uploadedGalleryVideo = {
          filename: safeFilename,
          url: stored.imageUrl,
          videoUrl: stored.imageUrl,
          videoStorageProvider: stored.storageProvider,
          videoStorageKey: stored.storageKey,
          videoMimeType: validated.mime,
          size: validated.size,
          videoFileSize: validated.size,
          originalName: request.file.originalname,
        };

        return next();
      } catch (uploadError) {
        console.error('[upload:gallery-videos] Storage upload error:', uploadError?.message || uploadError);
        return response.status(500).json({
          error: {
            message: uploadError?.message || 'Failed to save uploaded video to storage.',
            code: uploadError?.code || 'GALLERY_VIDEO_STORAGE_ERROR',
          },
        });
      }
    });
  };
}

export const handleGalleryVideoUpload = createGalleryVideoUploadMiddleware();
