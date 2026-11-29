import apiClient from './apiClient';

export async function fetchAdminDashboardOverview(range = '30d') {
  const response = await apiClient.get('/admin/dashboard/overview', {
    params: { range },
  });
  return response.data;
}
