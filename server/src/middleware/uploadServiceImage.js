import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import multer from 'multer';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Storage directory for uploaded service images
const UPLOADS_DIR = path.resolve(__dirname, '../../uploads/services');

// Ensure directory exists
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

// 5 MB max file size
const MAX_FILE_SIZE = 5 * 1024 * 1024;

const storage = multer.memoryStorage();

const upload = multer({
  storage,
  limits: {
    fileSize: MAX_FILE_SIZE,
  },
  fileFilter: (_req, file, cb) => {
    // Basic declared MIME check
    const allowedDeclaredMimes = ['image/jpeg', 'image/png', 'image/webp', 'image/jpg'];
    if (!allowedDeclaredMimes.includes(file.mimetype.toLowerCase())) {
      const err = new Error('Invalid file format. Only JPEG, PNG, and WebP images are permitted.');
      err.code = 'INVALID_IMAGE_FORMAT';
      return cb(err, false);
    }
    cb(null, true);
  },
});

/**
 * Validates real binary magic bytes of the buffer.
 * Supports:
 * - JPEG: FF D8 FF
 * - PNG: 89 50 4E 47 0D 0A 1A 0A
 * - WebP: RIFF (bytes 0-3) and WEBP (bytes 8-11)
 */
export function validateImageMagicBytes(buffer) {
  if (!buffer || buffer.length < 12) {
    return null;
  }

  // JPEG signature: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mime: 'image/jpeg', ext: '.jpg' };
  }

  // PNG signature: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { mime: 'image/png', ext: '.png' };
  }

  // WebP signature: RIFF at offset 0, WEBP at offset 8
  const riff = buffer.toString('ascii', 0, 4);
  const webp = buffer.toString('ascii', 8, 12);
  if (riff === 'RIFF' && webp === 'WEBP') {
    return { mime: 'image/webp', ext: '.webp' };
  }

  return null;
}

/**
 * Middleware wrapper for single image upload with error handling & magic byte verification.
 */
export function handleServiceImageUpload(request, response, next) {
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
      // Generate safe unique filename
      const uniqueSuffix = `${Date.now()}_${crypto.randomBytes(8).toString('hex')}`;
      const safeFilename = `svc_${uniqueSuffix}${detected.ext}`;
      const filePath = path.join(UPLOADS_DIR, safeFilename);

      // Write validated buffer to disk
      await fs.promises.writeFile(filePath, request.file.buffer);

      // Attach file metadata for controller
      request.uploadedImage = {
        filename: safeFilename,
        filePath,
        url: `/uploads/services/${safeFilename}`,
        mimeType: detected.mime,
        size: request.file.size,
        originalName: request.file.originalname,
      };

      return next();
    } catch (saveError) {
      console.error('[upload] Failed to write image to disk:', saveError);
      return response.status(500).json({
        error: {
          message: 'Failed to save uploaded image to server storage.',
          code: 'DISK_WRITE_ERROR',
        },
      });
    }
  });
}
