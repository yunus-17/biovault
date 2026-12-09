import {
  removeMediaObject,
  uploadMediaBuffer,
} from './mediaStorage.js';

/**
 * Upload validated image buffer to configured gallery storage provider ('supabase' or 'local').
 */
export async function uploadGalleryBuffer({ buffer, filename, mimeType }) {
  return uploadMediaBuffer({
    folder: 'gallery',
    buffer,
    filename,
    mimeType,
  });
}

/**
 * Safely remove a stored gallery image object during rollback or post-update replacement cleanup.
 * Never throws so callers can run best-effort cleanup cleanly.
 */
export async function removeGalleryObject({ storageProvider, storageKey }) {
  return removeMediaObject({
    storageProvider,
    storageKey,
    folder: 'gallery',
  });
}

/**
 * Upload validated video buffer to configured gallery video storage provider ('supabase' or 'local').
 */
export async function uploadGalleryVideoBuffer({ buffer, filename, mimeType }) {
  return uploadMediaBuffer({
    folder: 'gallery-videos',
    buffer,
    filename,
    mimeType,
  });
}

/**
 * Safely remove a stored gallery video object during rollback, replacement, removal, or deletion.
 * Only operates within the gallery-videos storage path/folder and never touches image objects.
 */
export async function removeGalleryVideoObject({ storageProvider, storageKey }) {
  if (!storageKey || typeof storageKey !== 'string') return false;
  if (storageProvider === 'supabase' && !storageKey.startsWith('gallery-videos/')) {
    return false;
  }
  return removeMediaObject({
    storageProvider,
    storageKey,
    folder: 'gallery-videos',
  });
}
