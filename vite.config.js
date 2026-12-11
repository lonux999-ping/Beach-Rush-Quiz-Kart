import { defineConfig } from 'vite';

// Client ada di folder client/, hasil build ke dist/ agar bisa disajikan server Express.
export default defineConfig({
  root: 'client',
  // Path relatif agar bisa di-hosting di subfolder (mis. itch.io).
  base: './',
  server: {
    port: 5173,
    proxy: {
      // Disiapkan untuk Fase 5 (Socket.io).
      '/socket.io': { target: 'http://localhost:3000', ws: true },
    },
  },
  build: {
    outDir: '../dist',
    emptyOutDir: true,
  },
});
