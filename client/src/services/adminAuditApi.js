import apiClient from './apiClient';

export async function fetchAdminAuditLogs(params = {}) {
  const response = await apiClient.get('/admin/audit-logs', { params });
  return response.data;
}

export async function deleteAdminAuditLog(id) {
  const response = await apiClient.delete(`/admin/audit-logs/${encodeURIComponent(id)}`);
  return response.data;
}

export async function bulkDeleteAdminAuditLogs(ids) {
  const response = await apiClient.delete('/admin/audit-logs', {
    data: { ids },
  });
  return response.data;
}
