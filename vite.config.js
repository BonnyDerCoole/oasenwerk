import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: { host: '0.0.0.0', port: 3000 },
  preview: { host: '0.0.0.0', port: 4173 },
  build: { target: 'es2020', chunkSizeWarningLimit: 1500 },
  test: { include: ['tests/**/*.test.js'], environment: 'node' },
});
