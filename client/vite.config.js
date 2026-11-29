import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    proxy: {
      '/uploads': {
        target: 'http://127.0.0.1:5000',
        changeOrigin: true,
      },
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('/node_modules/three/')) {
            return 'three-vendor';
          }
          if (id.includes('/node_modules/@react-three/fiber/')) {
            return 'react-three-vendor';
          }
          if (id.includes('/node_modules/gsap/')) {
            return 'gsap-vendor';
          }
          return undefined;
        },
      },
    },
  },
});
