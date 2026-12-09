import apiClient from './apiClient';
import { downloadAdminExport } from '../utils/adminExportDownload';

/**
 * Fetch paginated customers with search, relationship filter, and sorting.
 */
export async function fetchAdminCustomers({
  page = 1,
  limit = 15,
  search = '',
  type = 'all',
  sortBy = 'latestActivity',
  sortOrder = 'desc',
} = {}) {
  const params = { page, limit };
  if (search.trim()) params.search = search.trim();
  if (type && type !== 'all') params.type = type;
  if (sortBy) params.sortBy = sortBy;
  if (sortOrder) params.sortOrder = sortOrder;

  const response = await apiClient.get('/admin/customers', { params });
  return response.data;
}

/**
 * Fetch full customer profile and interaction history by opaque SHA-256 customer identifier.
 */
export async function fetchAdminCustomerById(customerId) {
  const response = await apiClient.get(`/admin/customers/${encodeURIComponent(customerId)}`);
  return response.data;
}

/**
 * Export all matching customers as CSV or XLSX.
 */
export async function exportAdminCustomers({
  format = 'csv',
  search = '',
  type = 'all',
  sortBy = 'latestActivity',
  sortOrder = 'desc',
} = {}) {
  const params = {};
  if (search.trim()) params.search = search.trim();
  if (type && type !== 'all') params.type = type;
  if (sortBy) params.sortBy = sortBy;
  if (sortOrder) params.sortOrder = sortOrder;

  return downloadAdminExport({
    endpoint: '/admin/customers/export',
    params,
    format,
    fallbackFilenamePrefix: 'biovault-customers',
  });
}

/**
 * Anonymize a customer's personal information across booking & enquiry records (superadmin only).
 */
export async function anonymizeAdminCustomer(customerId) {
  const response = await apiClient.post(
    `/admin/customers/${encodeURIComponent(customerId)}/anonymize`,
  );
  return response.data;
}

/**
 * Permanently delete a customer record (superadmin only; backend blocks if related bookings/enquiries exist).
 */
export async function deleteAdminCustomer(customerId) {
  const response = await apiClient.delete(`/admin/customers/${encodeURIComponent(customerId)}`);
  return response.data;
}
