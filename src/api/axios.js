import axios from 'axios';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000/api',
  headers: {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  },
});

// Otomatis kirim token Bearer jika sudah login
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('brownlov_token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Jika token expired / tidak valid (401), bersihkan sesi
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      localStorage.removeItem('brownlov_token');
      localStorage.removeItem('brownlov_user');
    }
    return Promise.reject(error);
  }
);

export default api;