import { defineConfig } from 'vite';

export default defineConfig({
  root: '../mobile/dist',
  server: {
    host: '0.0.0.0',
    port: 8081,
    strictPort: true,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:3001',
        changeOrigin: true,
      },
    },
  },
});
