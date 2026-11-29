import apiClient from './apiClient';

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
 * Create a new gallery item in MongoDB.
 */
export async function createAdminGalleryItem(itemData) {
  const response = await apiClient.post('/admin/gallery', itemData);
  return response.data;
}

/**
 * Update an existing gallery item by ID.
 */
export async function updateAdminGalleryItem(id, itemData) {
  const response = await apiClient.put(`/admin/gallery/${encodeURIComponent(id)}`, itemData);
  return response.data;
}

/**
 * Toggle the active/inactive status of a gallery item.
 */
export async function toggleAdminGalleryStatus(id, isActive) {
  const response = await apiClient.patch(`/admin/gallery/${encodeURIComponent(id)}/status`, {
    isActive,
  });
  return response.data;
}

/**
 * Reorder gallery items up/down or via orderedIds array.
 */
export async function reorderAdminGalleryItems(payload) {
  const response = await apiClient.patch('/admin/gallery/reorder', payload);
  return response.data;
}
