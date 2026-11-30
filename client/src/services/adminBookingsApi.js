import apiClient from './apiClient';
import { downloadAdminExport } from '../utils/adminExportDownload';

/**
 * Fetch paginated bookings with search and filters.
 */
export async function fetchAdminBookings({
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

  const response = await apiClient.get('/admin/bookings', { params });
  return response.data;
}

/**
 * Fetch a single booking's complete details by ID or booking reference.
 */
export async function fetchAdminBookingById(id) {
  const response = await apiClient.get(`/admin/bookings/${encodeURIComponent(id)}`);
  return response.data;
}

/**
 * Update the status of an existing booking.
 */
export async function updateAdminBookingStatus(id, status) {
  const response = await apiClient.patch(`/admin/bookings/${encodeURIComponent(id)}/status`, {
    status,
  });
  return response.data;
}

/**
 * Update internal admin notes for a booking.
 */
export async function updateAdminBookingNotes(id, adminNotes) {
  const response = await apiClient.patch(`/admin/bookings/${encodeURIComponent(id)}/notes`, {
    adminNotes,
  });
  return response.data;
}

/**
 * Export all matching bookings as CSV or XLSX.
 */
export async function exportAdminBookings({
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
    endpoint: '/admin/bookings/export',
    params,
    format,
    fallbackFilenamePrefix: 'biovault-bookings',
  });
}
