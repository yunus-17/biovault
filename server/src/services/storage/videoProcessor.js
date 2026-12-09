import path from 'path';

export const MAX_VIDEO_FILE_SIZE_BYTES = 25 * 1024 * 1024; // 25 MB
export const ALLOWED_VIDEO_MIMES = ['video/mp4', 'video/webm'];
export const ALLOWED_VIDEO_EXTENSIONS = ['.mp4', '.webm'];

const FORMAT_MAP = {
  mp4: { mime: 'video/mp4', ext: '.mp4' },
  webm: { mime: 'video/webm', ext: '.webm' },
};

/**
 * Detect MP4 ('ftyp' at offset 4) or WebM (EBML 0x1A 0x45 0xDF 0xA3 at offset 0)
 * from the uploaded buffer header.
 */
export function detectVideoFormatFromBuffer(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) {
    return null;
  }

  // ISO Base Media File Format (MP4)
  if (buffer.subarray(4, 8).toString('ascii') === 'ftyp') {
    return 'mp4';
  }

  // EBML header used by WebM / Matroska
  if (
    buffer[0] === 0x1a &&
    buffer[1] === 0x45 &&
    buffer[2] === 0xdf &&
    buffer[3] === 0xa3
  ) {
    return 'webm';
  }

  return null;
}

/**
 * Validate uploaded gallery video buffer, declared MIME type, filename extension,
 * size limit (25 MB), and binary container signature.
 */
export function validateVideoUpload({ buffer, originalName = '', declaredMime = '' }) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    const err = new Error('Uploaded video file is empty.');
    err.status = 400;
    err.code = 'EMPTY_VIDEO_UPLOAD';
    throw err;
  }

  if (buffer.length > MAX_VIDEO_FILE_SIZE_BYTES) {
    const err = new Error('Video file size exceeds the 25 MB maximum limit.');
    err.status = 400;
    err.code = 'FILE_TOO_LARGE';
    throw err;
  }

  const ext = path.extname(String(originalName || '')).toLowerCase();
  if (!ALLOWED_VIDEO_EXTENSIONS.includes(ext)) {
    const err = new Error('Invalid file extension. Only .mp4 and .webm videos are permitted.');
    err.status = 400;
    err.code = 'INVALID_VIDEO_EXTENSION';
    throw err;
  }

  const normalizedMime = String(declaredMime || '').toLowerCase().trim();
  if (!ALLOWED_VIDEO_MIMES.includes(normalizedMime)) {
    const err = new Error('Invalid file format. Only MP4 and WebM videos are permitted.');
    err.status = 400;
    err.code = 'INVALID_VIDEO_FORMAT';
    throw err;
  }

  const detected = detectVideoFormatFromBuffer(buffer);
  if (!detected || !FORMAT_MAP[detected]) {
    const err = new Error('File content could not be verified as a valid MP4 or WebM video.');
    err.status = 400;
    err.code = 'INVALID_VIDEO_CONTENT';
    throw err;
  }

  const spec = FORMAT_MAP[detected];
  if (spec.ext !== ext || spec.mime !== normalizedMime) {
    const err = new Error('Video file extension, MIME type, and file header do not match.');
    err.status = 400;
    err.code = 'MISMATCHED_VIDEO_FORMAT';
    throw err;
  }

  return {
    ext: spec.ext,
    mime: spec.mime,
    size: buffer.length,
  };
}
