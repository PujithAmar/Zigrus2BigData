import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath, URL } from 'node:url';
import { resolve } from 'node:path';

// Multi-page app (MPA): two HTML entries.
//  - index.html  → Landing page built on the TealTreasuryLanding component
//  - app.html    → the original Zigrus tab SPA (Overview / Query console / Restaurant data)
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    port: 5173,
    host: '0.0.0.0',
    // Allow the sandbox preview host (e2b.app) in addition to localhost.
    allowedHosts: true,
    // Limit file watching to project source (sandbox has limited inotify watchers).
    watch: {
      ignored: ['**/node_modules/**', '**/.local/**', '**/.cache/**', '**/dist/**', '**/.pnpm/**'],
    },
    proxy: {
      '/api': {
        target: `http://localhost:${process.env.PORT ?? 8787}`,
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: true,
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        app: resolve(import.meta.dirname, 'app.html'),
      },
    },
  },
});
