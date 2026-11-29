import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      includeAssets: ['icons/apple-touch-icon.png'],
      manifest: {
        name: 'DawaDaar',
        short_name: 'DawaDaar',
        description: 'Voice-first pharmacy counter in Hindi and English',
        lang: 'hi',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        theme_color: '#0B6E4F',
        background_color: '#F7F5F0',
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Mukta ships woff2 and woff for every subset; woff2 covers every browser the app supports.
        globPatterns: ['**/*.{js,css,html,woff2,png,svg,ico}'],
        navigateFallback: '/index.html',
        cleanupOutdatedCaches: true,
        // The medicine catalogue is not precached (21 MB); each file is kept once used (offline) and refreshed in the background.
        runtimeCaching: [{ urlPattern: /\/catalogue\/[a-z0-9]+\.json$/, handler: 'StaleWhileRevalidate', options: { cacheName: 'catalogue', expiration: { maxEntries: 260 } } }],
      },
    }),
  ],
  test: { include: ['tests/**/*.test.ts'], environment: 'node' },
});
