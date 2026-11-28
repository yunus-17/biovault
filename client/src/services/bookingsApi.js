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
