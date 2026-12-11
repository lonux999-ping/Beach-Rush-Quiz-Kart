import { defineConfig } from 'vite';

// Client ada di folder client/, hasil build ke dist/ untuk GitHub Pages (statis).
export default defineConfig({
  root: 'client',
  // Path relatif agar bisa di-hosting di subfolder (mis. itch.io).
  base: './',
  build: {
    outDir: '../dist',
    emptyOutDir: true,
  },
});
