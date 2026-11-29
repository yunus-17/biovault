import apiClient, { setCsrfToken } from './apiClient';

export async function fetchAdminSettings() {
  const response = await apiClient.get('/admin/settings');
  return response.data;
}

export async function updateAdminPassword(payload) {
  const response = await apiClient.patch('/admin/settings/password', payload);
  if (response.data?.csrfToken) {
    setCsrfToken(response.data.csrfToken);
  }
  return response.data;
}

export async function revokeOtherSessions() {
  const response = await apiClient.post('/admin/settings/sessions/revoke-others');
  return response.data;
}
