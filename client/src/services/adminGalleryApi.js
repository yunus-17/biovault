import apiClient from './apiClient';
import { invalidateGalleryCache } from './galleryApi';

/**
 * Fetch all gallery items for the admin portal with optional search, category, and status filters.
 */
export async function fetchAdminGalleryItems({
  search = '',
  category = 'All',
  status = 'all',
} = {}) {
  const params = {};
  if (search.trim()) params.search = search.trim();
  if (category && category !== 'All') params.category = category;
  if (status && status !== 'all') params.status = status;

  const response = await apiClient.get('/admin/gallery', { params });
  return response.data;
}

/**
 * Upload an image file directly from the administrator's device to configured storage.
 */
export async function uploadGalleryImageFile(file, onProgress) {
  const formData = new FormData();
  formData.append('image', file);

  const response = await apiClient.post('/admin/gallery/upload', formData, {
    headers: {
      'Content-Type': 'multipart/form-data',
    },
    onUploadProgress: (progressEvent) => {
      if (onProgress && progressEvent.total) {
        const percentCompleted = Math.round((progressEvent.loaded * 100) / progressEvent.total);
        onProgress(percentCompleted);
      }
    },
  });
  return response.data;
}

/**
 * Upload an optional MP4/WebM video file directly from the administrator's device to storage.
 */
export async function uploadGalleryVideoFile(file, onProgress) {
  const formData = new FormData();
  formData.append('video', file);

  const response = await apiClient.post('/admin/gallery/upload-video', formData, {
    headers: {
      'Content-Type': 'multipart/form-data',
    },
    onUploadProgress: (progressEvent) => {
      if (onProgress && progressEvent.total) {
        const percentCompleted = Math.round((progressEvent.loaded * 100) / progressEvent.total);
        onProgress(percentCompleted);
      }
    },
  });
  return response.data;
}

/**
 * Create a new gallery item in MongoDB.
 */
export async function createAdminGalleryItem(itemData, { idempotencyKey } = {}) {
  const headers = idempotencyKey ? { 'X-Idempotency-Key': idempotencyKey } : undefined;
  const response = await apiClient.post('/admin/gallery', itemData, headers ? { headers } : undefined);
  invalidateGalleryCache();
  return response.data;
}

/**
 * Update an existing gallery item by ID.
 */
export async function updateAdminGalleryItem(id, itemData) {
  const response = await apiClient.put(`/admin/gallery/${encodeURIComponent(id)}`, itemData);
  invalidateGalleryCache();
  return response.data;
}

/**
 * Permanently delete a gallery item and clean up its associated media in storage.
 */
export async function deleteAdminGalleryItem(id) {
  const response = await apiClient.delete(`/admin/gallery/${encodeURIComponent(id)}`);
  invalidateGalleryCache();
  return response.data;
}

/**
 * Toggle the active/inactive status of a gallery item.
 */
export async function toggleAdminGalleryStatus(id, isActive) {
  const response = await apiClient.patch(`/admin/gallery/${encodeURIComponent(id)}/status`, {
    isActive,
  });
  invalidateGalleryCache();
  return response.data;
}

/**
 * Reorder gallery items up/down or via orderedIds array.
 */
export async function reorderAdminGalleryItems(payload) {
  const response = await apiClient.patch('/admin/gallery/reorder', payload);
  invalidateGalleryCache();
  return response.data;
}
