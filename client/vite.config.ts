import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// CLIENT_BASE_PATH lets the production bundle be served from a sub-path
// (e.g. /file_handler/ behind a reverse proxy). Defaults to the site root.
const basePath = process.env.CLIENT_BASE_PATH || '/';

export default defineConfig({
  plugins: [react()],
  base: basePath,
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:3000',
      '/health': 'http://localhost:3000',
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
});
