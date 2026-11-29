import apiClient from './apiClient.js';

export async function submitBooking(payload, { signal } = {}) {
  const response = await apiClient.post('/bookings', payload, { signal });
  return response.data;
}

export async function fetchBookingReceipt(bookingId, token, { signal } = {}) {
  const response = await apiClient.get(
    `/bookings/${encodeURIComponent(bookingId)}/receipt`,
    {
      params: { token },
      signal,
    },
  );
  return response.data;
}

export async function downloadBookingQuotationPdf(bookingId, token) {
  const response = await apiClient.get(
    `/bookings/${encodeURIComponent(bookingId)}/quotation-pdf`,
    {
      params: { token },
      responseType: 'blob',
    },
  );

  const blob = new Blob([response.data], { type: 'application/pdf' });
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `BIOVAULT-Quotation-${bookingId}.pdf`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
}
