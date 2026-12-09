import apiClient from './apiClient';
import { invalidateServicesCache } from './servicesApi';

/**
 * Fetch all services for the admin portal with optional search, category, and status filters.
 */
export async function fetchAdminServices({
  search = '',
  category = 'All',
  status = 'all',
} = {}) {
  const params = {};
  if (search.trim()) params.search = search.trim();
  if (category && category !== 'All') params.category = category;
  if (status && status !== 'all') params.status = status;

  const response = await apiClient.get('/admin/services', { params });
  return response.data;
}

/**
 * Fetch full details of an individual service by MongoDB ID or slug.
 */
export async function fetchAdminServiceById(id) {
  const response = await apiClient.get(`/admin/services/${encodeURIComponent(id)}`);
  return response.data;
}

/**
 * Create a new service in the catalogue.
 */
export async function createAdminService(serviceData) {
  const response = await apiClient.post('/admin/services', serviceData);
  invalidateServicesCache();
  return response.data;
}

/**
 * Update an existing service by ID.
 */
export async function updateAdminService(id, serviceData) {
  const response = await apiClient.put(`/admin/services/${encodeURIComponent(id)}`, serviceData);
  invalidateServicesCache();
  return response.data;
}

/**
 * Toggle the active/inactive status of a service.
 */
export async function toggleAdminServiceStatus(id, isActive) {
  const response = await apiClient.patch(`/admin/services/${encodeURIComponent(id)}/status`, {
    isActive,
  });
  invalidateServicesCache();
  return response.data;
}

/**
 * Permanently delete an unreferenced service from the catalogue.
 */
export async function deleteAdminService(id) {
  const response = await apiClient.delete(`/admin/services/${encodeURIComponent(id)}`);
  invalidateServicesCache();
  return response.data;
}

/**
 * Reorder services: move a service up/down or submit an ordered array of IDs.
 */
export async function reorderAdminServices(payload) {
  const response = await apiClient.patch('/admin/services/reorder', payload);
  invalidateServicesCache();
  return response.data;
}

/**
 * Upload an image file directly from the administrator's device.
 */
export async function uploadServiceImageFile(file, onProgress) {
  const formData = new FormData();
  formData.append('image', file);

  const response = await apiClient.post('/admin/services/upload', formData, {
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
