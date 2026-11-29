import apiClient from './apiClient';

/**
 * Fetch active public gallery items from GET /api/gallery.
 * Never exposes internal storage keys or admin credentials.
 */
export async function fetchPublicGallery({ category = 'All', signal } = {}) {
  const params = {};
  if (category && category !== 'All') {
    params.category = category;
  }
  const response = await apiClient.get('/gallery', { params, signal });
  return response.data;
}
