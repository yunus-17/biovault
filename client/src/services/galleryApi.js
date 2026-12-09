import apiClient from './apiClient';

const GALLERY_CACHE_TTL_MS = 60_000;
let cachedGalleryList = null;
let cachedGalleryAt = 0;

export function invalidateGalleryCache() {
  cachedGalleryList = null;
  cachedGalleryAt = 0;
}

/**
 * Fetch active public gallery items from GET /api/gallery.
 * Never exposes internal storage keys or admin credentials.
 */
export async function fetchPublicGallery({ category = 'All', signal, forceRefresh = false } = {}) {
  const isAll = !category || category === 'All';
  if (
    isAll &&
    !forceRefresh &&
    cachedGalleryList &&
    Date.now() - cachedGalleryAt < GALLERY_CACHE_TTL_MS
  ) {
    return cachedGalleryList;
  }

  const params = {};
  if (category && category !== 'All') {
    params.category = category;
  }
  const response = await apiClient.get('/gallery', { params, signal });
  if (isAll && response.data) {
    cachedGalleryList = response.data;
    cachedGalleryAt = Date.now();
  }
  return response.data;
}
