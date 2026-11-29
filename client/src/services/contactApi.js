import apiClient from './apiClient.js';

/**
 * Submit a customer or researcher contact enquiry.
 * Reuses the existing central apiClient with baseURL and timeout configured.
 *
 * @param {Object} payload - { fullName, email, phone, institution, subject, message, website }
 * @param {Object} [options]
 * @param {AbortSignal} [options.signal]
 * @returns {Promise<{ message: string, enquiryReference: string }>}
 */
export async function submitEnquiry(payload, { signal } = {}) {
  const response = await apiClient.post('/enquiries', payload, { signal });
  return response.data;
}
