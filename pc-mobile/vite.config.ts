import { defineConfig } from 'vite'

export default defineConfig({
  // Relative asset paths, so the built game works from any folder or address.
  base: './',
  server: { host: '127.0.0.1', port: 47702, strictPort: true },
  preview: { host: '127.0.0.1', port: 47703, strictPort: true },
  build: { chunkSizeWarningLimit: 900 }
})
