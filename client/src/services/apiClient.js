import axios from 'axios';

let currentCsrfToken = null;

export function setCsrfToken(token) {
  currentCsrfToken = token;
}

export function getCsrfToken() {
  return currentCsrfToken;
}

const configuredApiBaseUrl =
  (typeof import.meta !== 'undefined' &&
    (import.meta.env?.VITE_API_BASE_URL || import.meta.env?.VITE_API_URL || '')) ||
  '';

const apiBaseUrl =
  configuredApiBaseUrl.trim().replace(/\/+$/, '') || 'http://127.0.0.1:5000/api';

const apiClient = axios.create({
  baseURL: apiBaseUrl,
  timeout: 30000, // 30 seconds: prevents client abort while backend completes DB persistence & email dispatch (15s ceiling)
  withCredentials: true,
  headers: {
    Accept: 'application/json',
    'Content-Type': 'application/json',
  },
});

// Attach CSRF protection headers on all outgoing client requests
apiClient.interceptors.request.use((config) => {
  if (currentCsrfToken) {
    config.headers['x-csrf-token'] = currentCsrfToken;
  }
  config.headers['X-Requested-With'] = 'XMLHttpRequest';
  return config;
});

export default apiClient;
