import apiClient from './apiClient';
import { downloadAdminExport } from '../utils/adminExportDownload';

/**
 * Fetch paginated enquiries with search and status/date filters.
 */
export async function fetchAdminEnquiries({
  page = 1,
  limit = 10,
  search = '',
  status = 'all',
  dateFrom = '',
  dateTo = '',
} = {}) {
  const params = { page, limit };
  if (search.trim()) params.search = search.trim();
  if (status && status !== 'all') params.status = status;
  if (dateFrom) params.dateFrom = dateFrom;
  if (dateTo) params.dateTo = dateTo;

  const response = await apiClient.get('/admin/enquiries', { params });
  return response.data;
}

/**
 * Fetch complete details of a single enquiry by reference or ID.
 */
export async function fetchAdminEnquiryById(id) {
  const response = await apiClient.get(`/admin/enquiries/${encodeURIComponent(id)}`);
  return response.data;
}

/**
 * Update the workflow status of an existing enquiry.
 */
export async function updateAdminEnquiryStatus(id, status) {
  const response = await apiClient.patch(`/admin/enquiries/${encodeURIComponent(id)}/status`, {
    status,
  });
  return response.data;
}

/**
 * Update internal admin notes for an enquiry.
 */
export async function updateAdminEnquiryNotes(id, adminNotes) {
  const response = await apiClient.patch(`/admin/enquiries/${encodeURIComponent(id)}/notes`, {
    adminNotes,
  });
  return response.data;
}

/**
 * Export all matching enquiries as CSV or XLSX.
 */
export async function exportAdminEnquiries({
  format = 'csv',
  search = '',
  status = 'all',
  dateFrom = '',
  dateTo = '',
} = {}) {
  const params = {};
  if (search.trim()) params.search = search.trim();
  if (status && status !== 'all') params.status = status;
  if (dateFrom) params.dateFrom = dateFrom;
  if (dateTo) params.dateTo = dateTo;

  return downloadAdminExport({
    endpoint: '/admin/enquiries/export',
    params,
    format,
    fallbackFilenamePrefix: 'biovault-enquiries',
  });
}
