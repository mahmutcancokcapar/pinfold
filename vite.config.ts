import { resolve } from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const host = process.env.TAURI_DEV_HOST;

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': resolve(__dirname, 'src'),
    },
  },
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host
      ? {
          protocol: 'ws',
          host,
          port: 1421,
        }
      : undefined,
    watch: {
      ignored: ['**/src-tauri/**'],
    },
  },
  build: {
    rollupOptions: {
      input: {
        hub: resolve(__dirname, 'hub.html'),
        note: resolve(__dirname, 'note.html'),
        quickCapture: resolve(__dirname, 'quick-capture.html'),
        screenshotOverlay: resolve(__dirname, 'screenshot-overlay.html'),
        imageViewer: resolve(__dirname, 'image-viewer.html'),
        clipboard: resolve(__dirname, 'clipboard.html'),
        recordingOverlay: resolve(__dirname, 'recording-overlay.html'),
        recordingControls: resolve(__dirname, 'recording-controls.html'),
        videoPreview: resolve(__dirname, 'video-preview.html'),
      },
    },
  },
});
