import axios from 'axios';

let currentCsrfToken = null;

export function setCsrfToken(token) {
  currentCsrfToken = token;
}

export function getCsrfToken() {
  return currentCsrfToken;
}

const apiClient = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api',
  timeout: 10000,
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
