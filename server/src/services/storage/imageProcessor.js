import sharp from 'sharp';

export const MAX_IMAGE_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MIN_IMAGE_DIMENSION = 16;
export const MAX_INPUT_DIMENSION = 8000;
export const MAX_INPUT_PIXELS = 36_000_000; // Decompression-bomb ceiling (~36 MP)
export const MAX_OUTPUT_DIMENSION = 1600;
export const ALLOWED_DECLARED_MIMES = Object.freeze([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

/**
 * Validates real binary magic bytes of an image buffer.
 * Supports JPEG, PNG, and WebP. Rejects SVG, HTML, and spoofed binary headers.
 */
export function validateImageMagicBytes(buffer) {
  if (!buffer || buffer.length < 12) {
    return null;
  }

  // JPEG signature: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mime: 'image/jpeg', ext: '.jpg', sharpFormat: 'jpeg' };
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
    return { mime: 'image/png', ext: '.png', sharpFormat: 'png' };
  }

  // WebP signature: RIFF at offset 0, WEBP at offset 8
  const riff = buffer.toString('ascii', 0, 4);
  const webp = buffer.toString('ascii', 8, 12);
  if (riff === 'RIFF' && webp === 'WEBP') {
    return { mime: 'image/webp', ext: '.webp', sharpFormat: 'webp' };
  }

  return null;
}

function createValidationError(code, message) {
  const err = new Error(message);
  err.code = code;
  err.status = 400;
  return err;
}

/**
 * Validates image binary signature, dimensions, and pixel ceiling, then strips
 * EXIF/GPS metadata, auto-rotates, resizes oversized imagery, and optimizes output.
 */
export async function validateAndOptimizeImage(
  buffer,
  {
    maxOutputDimension = MAX_OUTPUT_DIMENSION,
    quality = 84,
  } = {},
) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw createValidationError('NO_FILE_UPLOADED', 'No image file was uploaded.');
  }

  if (buffer.length > MAX_IMAGE_FILE_SIZE_BYTES) {
    throw createValidationError(
      'FILE_TOO_LARGE',
      'Image file size exceeds the 5 MB maximum limit.',
    );
  }

  const detected = validateImageMagicBytes(buffer);
  if (!detected) {
    throw createValidationError(
      'INVALID_FILE_SIGNATURE',
      'Security validation failed: The uploaded file content does not match genuine JPEG, PNG, or WebP image data.',
    );
  }

  let metadata;
  try {
    metadata = await sharp(buffer, {
      limitInputPixels: MAX_INPUT_PIXELS,
      failOn: 'error',
    }).metadata();
  } catch (metaErr) {
    const rawMsg = String(metaErr?.message || '');
    if (/pixel limit|exceeds pixel/i.test(rawMsg)) {
      throw createValidationError(
        'IMAGE_DIMENSIONS_TOO_LARGE',
        'Image resolution exceeds maximum allowed pixel limit (36 MP).',
      );
    }
    throw createValidationError(
      'INVALID_IMAGE_CONTENT',
      'Image file could not be decoded safely as a valid JPEG, PNG, or WebP image.',
    );
  }

  if (!metadata || metadata.format !== detected.sharpFormat) {
    throw createValidationError(
      'INVALID_FILE_SIGNATURE',
      'Image structure does not match its detected file signature.',
    );
  }

  const width = Number(metadata.width || 0);
  const height = Number(metadata.height || 0);

  if (width < MIN_IMAGE_DIMENSION || height < MIN_IMAGE_DIMENSION) {
    throw createValidationError(
      'IMAGE_DIMENSIONS_TOO_SMALL',
      `Image dimensions must be at least ${MIN_IMAGE_DIMENSION}x${MIN_IMAGE_DIMENSION} pixels.`,
    );
  }

  if (width > MAX_INPUT_DIMENSION || height > MAX_INPUT_DIMENSION) {
    throw createValidationError(
      'IMAGE_DIMENSIONS_TOO_LARGE',
      `Image dimensions cannot exceed ${MAX_INPUT_DIMENSION}x${MAX_INPUT_DIMENSION} pixels.`,
    );
  }

  // Re-encode with EXIF orientation normalization & without preserving EXIF/GPS metadata
  let pipeline = sharp(buffer, {
    limitInputPixels: MAX_INPUT_PIXELS,
    failOn: 'error',
  })
    .rotate()
    .resize({
      width: maxOutputDimension,
      height: maxOutputDimension,
      fit: 'inside',
      withoutEnlargement: true,
    });

  if (detected.sharpFormat === 'jpeg') {
    pipeline = pipeline.jpeg({
      quality,
      mozjpeg: true,
      progressive: true,
    });
  } else if (detected.sharpFormat === 'png') {
    pipeline = pipeline.png({
      compressionLevel: 9,
      adaptiveFiltering: true,
      palette: true,
    });
  } else {
    pipeline = pipeline.webp({
      quality,
      effort: 4,
    });
  }

  const { data: optimizedBuffer, info } = await pipeline.toBuffer({ resolveWithObject: true });

  return {
    buffer: optimizedBuffer,
    mime: detected.mime,
    ext: detected.ext,
    width: info.width || width,
    height: info.height || height,
    originalSize: buffer.length,
    optimizedSize: optimizedBuffer.length,
  };
}
