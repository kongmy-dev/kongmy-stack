import path from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src')
    }
  },
  server: {
    port: Number(process.env.WEB_PORT) || 5173,
    strictPort: !!process.env.WEB_PORT,
    proxy: {
      '/api': {
        target: `http://localhost:${process.env.VITE_API_PORT || '3000'}`,
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, '')
      }
    }
  }
});
