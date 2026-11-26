import apiClient from './apiClient.js';

export async function fetchServices({ category, search, signal } = {}) {
  const params = {};
  if (category && category !== 'All') {
    params.category = category;
  }
  if (search && search.trim()) {
    params.search = search.trim();
  }

  const response = await apiClient.get('/services', { params, signal });
  return response.data;
}

export async function fetchServiceBySlug(slug, { signal } = {}) {
  const response = await apiClient.get(`/services/${encodeURIComponent(slug)}`, { signal });
  return response.data;
}

export async function fetchServiceById(id, { signal } = {}) {
  const response = await apiClient.get(`/services/id/${encodeURIComponent(id)}`, { signal });
  return response.data;
}

export async function fetchServicesByCategory(category, { signal } = {}) {
  const response = await apiClient.get(
    `/services/category/${encodeURIComponent(category)}`,
    { signal },
  );
  return response.data;
}
