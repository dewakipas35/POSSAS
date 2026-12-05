import axios from 'axios';

const api = axios.create({
  baseURL: 'http://127.0.0.1:8000/api/v1',
  headers: {
    'Content-Type': 'application/json',
    'Accept': 'application/json',
  },
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Global Error Handler
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response) {
      // Handle Validation Errors (422)
      if (error.response.status === 422) {
        const data = error.response.data;
        if (data.errors) {
          const firstErrorKey = Object.keys(data.errors)[0];
          const firstErrorMessage = data.errors[firstErrorKey][0];
          error.response.data.message = firstErrorMessage;
        }
      } 
      // Handle Server Errors (500+)
      else if (error.response.status >= 500) {
        // Prevent leaking database queries / stack traces
        error.response.data.message = "Terjadi kesalahan internal pada server. Silakan coba lagi.";
      }
    } else if (error.request) {
      // Network Error
      error.message = "Tidak dapat terhubung ke server. Periksa koneksi internet Anda.";
    }
    return Promise.reject(error);
  }
);

export default api;
