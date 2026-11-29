import apiClient from './apiClient';

export async function adminLogin(username, password) {
  const response = await apiClient.post('/admin/auth/login', { username, password });
  return response.data;
}

export async function adminLogout() {
  const response = await apiClient.post('/admin/auth/logout');
  return response.data;
}

export async function getAdminSession() {
  const response = await apiClient.get('/admin/auth/me');
  return response.data;
}
