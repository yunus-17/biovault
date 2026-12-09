import apiClient from './apiClient.js';

const SERVICES_CACHE_TTL_MS = 60_000;
let cachedServicesList = null;
let cachedServicesAt = 0;

export function invalidateServicesCache() {
  cachedServicesList = null;
  cachedServicesAt = 0;
}

export async function fetchServices({ category, search, signal, forceRefresh = false } = {}) {
  const isUnfiltered = (!category || category === 'All') && (!search || !search.trim());
  if (
    isUnfiltered &&
    !forceRefresh &&
    cachedServicesList &&
    Date.now() - cachedServicesAt < SERVICES_CACHE_TTL_MS
  ) {
    return cachedServicesList;
  }

  const params = {};
  if (category && category !== 'All') {
    params.category = category;
  }
  if (search && search.trim()) {
    params.search = search.trim();
  }

  const response = await apiClient.get('/services', { params, signal });
  if (isUnfiltered && response.data) {
    cachedServicesList = response.data;
    cachedServicesAt = Date.now();
  }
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
