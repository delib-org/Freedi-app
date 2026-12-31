/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import path from 'path';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },

  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
      '@freedi/shared-utils': path.resolve(__dirname, '../../packages/shared-utils/src'),
    },
  },

  css: {
    preprocessorOptions: {
      scss: {
        api: 'modern-compiler',
      },
    },
  },

  plugins: [
    VitePWA({
      // A new deploy installs in the background and takes over on the next load.
      registerType: 'autoUpdate',
      // Registered by hand in src/index.ts (`virtual:pwa-register`), as Join does,
      // so a browser that refuses service workers cannot raise an unhandled rejection.
      injectRegister: false,
      includeAssets: ['favicon.ico', 'favicon.svg', 'icons/launch.svg', 'icons/apple-touch-icon.png'],
      workbox: {
        // The app shell only. Images (logos, icons) are cached on first use below.
        globPatterns: ['**/*.{js,css,html,woff2}'],
        globIgnores: ['**/*.map'],
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
        navigateFallback: '/index.html',
        // Firebase's auth handler lives under /__/.
        navigateFallbackDenylist: [/^\/api\//, /^\/__\//],
        runtimeCaching: [
          // Live data, sign-in, App Check and callable functions always go to the
          // network: a cached answer here would show a host stale tables.
          {
            urlPattern: /^https:\/\/firestore\.googleapis\.com\/.*/i,
            handler: 'NetworkOnly',
          },
          {
            urlPattern: /^https:\/\/(www\.)?googleapis\.com\/identitytoolkit\/.*/i,
            handler: 'NetworkOnly',
          },
          {
            urlPattern: /^https:\/\/securetoken\.googleapis\.com\/.*/i,
            handler: 'NetworkOnly',
          },
          {
            urlPattern: /^https:\/\/firebaseappcheck\.googleapis\.com\/.*/i,
            handler: 'NetworkOnly',
          },
          {
            urlPattern: /^https:\/\/[a-z0-9-]+\.(cloudfunctions\.net|run\.app)\/.*/i,
            handler: 'NetworkOnly',
          },
          {
            urlPattern: ({ request, sameOrigin }) =>
              Boolean(sameOrigin) && request.destination === 'image',
            handler: 'CacheFirst',
            options: {
              cacheName: 'image-cache',
              expiration: { maxEntries: 60, maxAgeSeconds: 60 * 60 * 24 * 30 },
              cacheableResponse: { statuses: [200] },
            },
          },
        ],
      },
      devOptions: {
        enabled: false,
      },
      manifest: {
        id: '/',
        name: 'WizCol Tables',
        short_name: 'Tables',
        description: 'WizCol Tables: divide a crowd into balanced tables.',
        lang: 'he',
        dir: 'auto',
        theme_color: '#91401d',
        background_color: '#91401d',
        display: 'standalone',
        orientation: 'any',
        scope: '/',
        start_url: '/',
        categories: ['productivity', 'business'],
        icons: [
          { src: '/icons/icon-48.png?v=wc2', sizes: '48x48', type: 'image/png', purpose: 'any' },
          { src: '/icons/icon-72.png?v=wc2', sizes: '72x72', type: 'image/png', purpose: 'any' },
          { src: '/icons/icon-96.png?v=wc2', sizes: '96x96', type: 'image/png', purpose: 'any' },
          { src: '/icons/icon-128.png?v=wc2', sizes: '128x128', type: 'image/png', purpose: 'any' },
          { src: '/icons/icon-192.png?v=wc2', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/icons/icon-512.png?v=wc2', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/icons/icon-maskable-192.png?v=wc2', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
          { src: '/icons/icon-maskable-512.png?v=wc2', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          { src: '/icons/apple-touch-icon.png?v=wc2', sizes: '180x180', type: 'image/png', purpose: 'any' },
        ],
      },
    }),
  ],

  build: {
    rollupOptions: {
      output: {
        manualChunks(id: string): string | undefined {
          if (id.includes('node_modules/firebase') || id.includes('node_modules/@firebase')) {
            return 'firebase-sdk';
          }

          return undefined;
        },
      },
    },
  },
});
