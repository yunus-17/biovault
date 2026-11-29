import apiClient from './apiClient';

export async function fetchAdminAuditLogs(params = {}) {
  const response = await apiClient.get('/admin/audit-logs', { params });
  return response.data;
}
