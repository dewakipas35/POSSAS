import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const proxyTarget = process.env.BACKEND_PROXY_TARGET || 'http://127.0.0.1:8000';

const sharedProxy = {
  '/api': {
    target: proxyTarget,
    changeOrigin: true,
  },
  '/storage': {
    target: proxyTarget,
    changeOrigin: true,
  },
  '/broadcasting/auth': {
    target: proxyTarget,
    changeOrigin: true,
  },
};

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: sharedProxy,
  },
  preview: {
    proxy: sharedProxy,
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          'vendor-react': ['react', 'react-dom', 'react-router-dom'],
          'vendor-query': ['@tanstack/react-query', 'axios'],
          'vendor-realtime': ['laravel-echo', 'pusher-js'],
          'vendor-icons': ['lucide-react'],
          'vendor-datepicker': ['react-datepicker', 'date-fns'],
        },
      },
    },
  },
});
