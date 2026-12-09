import apiClient from './apiClient.js';

export async function initBookingIdempotency(initRequestId, recoveryToken, { signal } = {}) {
  const response = await apiClient.post(
    '/bookings/idempotency/init',
    {},
    {
      headers: {
        'X-Init-Request-Id': initRequestId,
        'X-Recovery-Token': recoveryToken,
      },
      signal,
    },
  );
  return response.data;
}

export async function getBookingIdempotencyStatus(key, recoveryToken, { signal } = {}) {
  const response = await apiClient.get(`/bookings/idempotency/${encodeURIComponent(key)}`, {
    headers: {
      'X-Recovery-Token': recoveryToken,
    },
    signal,
  });
  return response.data;
}

export async function abandonBookingIdempotency(key, recoveryToken, { signal } = {}) {
  const response = await apiClient.post(
    `/bookings/idempotency/${encodeURIComponent(key)}/abandon`,
    {},
    {
      headers: {
        'X-Recovery-Token': recoveryToken,
      },
      signal,
    },
  );
  return response.data;
}

export async function submitBooking(
  payload,
  { idempotencyKey, recoveryToken, signal } = {},
) {
  const headers = {};
  if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;
  if (recoveryToken) headers['X-Recovery-Token'] = recoveryToken;

  const response = await apiClient.post('/bookings', payload, {
    headers,
    signal,
  });
  return response.data;
}

export async function fetchBookingReceipt(bookingId, token, { signal } = {}) {
  const response = await apiClient.get(
    `/bookings/${encodeURIComponent(bookingId)}/receipt`,
    {
      headers: token ? { 'x-receipt-token': token } : {},
      signal,
    },
  );
  return response.data;
}

export async function downloadBookingQuotationPdf(bookingId, token) {
  const response = await apiClient.get(
    `/bookings/${encodeURIComponent(bookingId)}/quotation-pdf`,
    {
      headers: token ? { 'x-receipt-token': token } : {},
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
