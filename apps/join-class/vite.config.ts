/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import path from 'path';
import { appVersion } from './vite-plugin-app-version';
import { localePreload } from './vite-plugin-locale-preload';
import { preconnectHosts } from './vite-plugin-preconnect';
import { studentPrecache, withoutTeacherChunks } from './vite-plugin-student-precache';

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
    appVersion(),
    localePreload(),
    preconnectHosts(),
    studentPrecache(),
    VitePWA({
      registerType: 'autoUpdate',
      // Registered by hand in src/lib/serviceWorker.ts: late, with a handler for browsers that
      // refuse it, and without the plugin's own reload when a new worker takes over.
      injectRegister: false,
      // The manifest's eight PNG sizes are fetched by the browser when it installs the app; precaching
      // them put about 100 kB in the burst for no student's benefit. They are cached on first use
      // by the image rule below.
      includeManifestIcons: false,
      includeAssets: [
        'favicon.ico',
        'favicon.svg',
        'icons/launch.svg',
        'icons/apple-touch-icon.png',
      ],
      workbox: {
        // Deliberately narrow. The previous pattern also matched `png`, which
        // pulled the 512×512 logos and the full PWA icon set into the
        // install-time precache — ~1.5 MB fetched the moment the page loaded,
        // in direct competition with the first Firestore read on a slow
        // connection. Images are still cached, just on first real use, by the
        // `image-cache` runtime rule below.
        globPatterns: ['**/*.{js,css,html,woff2}'],
        globIgnores: [
          '**/*.map',
          // Locale chunks other than the visitor's own, plus the deferred
          // error-reporting SDK. Precaching all seven languages would put
          // ~45 kB of dictionaries nobody will read back into the
          // install-time burst we just removed. They're hashed and immutable,
          // so the runtime rule below caches whichever ones actually get used.
          'assets/{ar,de,es,fa,he,nl}-*.js',
          'assets/teacher-{ar,de,en,es,fa,he,nl}-*.js',
          'assets/feedback-{ar,de,en,es,fa,he,nl}-*.js',
          'assets/sentryClient-*.js',
          // The push worker (IA 22) is registered by itself at /class-push/.
          'class-push-sw.js',
        ],
        // Teacher-only chunks stay out of a student phone's install-time burst (S3); they are
        // cached on first use by the runtime rule below.
        manifestTransforms: [withoutTeacherChunks],
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//, /^\/__\//],
        runtimeCaching: [
          {
            // The hashed chunks kept out of the precache above — locale
            // dictionaries and the Sentry SDK. Filenames carry a content hash
            // and are served immutable, so CacheFirst is safe: a new build
            // produces a new URL rather than a stale hit.
            urlPattern: ({ url, sameOrigin }) =>
              Boolean(sameOrigin) && /^\/assets\/.*\.js$/.test(url.pathname),
            handler: 'CacheFirst',
            options: {
              cacheName: 'join-class-deferred-chunks',
              expiration: { maxEntries: 20, maxAgeSeconds: 60 * 60 * 24 * 30 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            urlPattern: /^https:\/\/firestore\.googleapis\.com\/.*/i,
            handler: 'NetworkFirst',
            options: {
              cacheName: 'join-class-firestore-cache',
              networkTimeoutSeconds: 10,
              expiration: { maxEntries: 50, maxAgeSeconds: 300 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            urlPattern: /^https:\/\/(www\.)?googleapis\.com\/identitytoolkit\/.*/i,
            handler: 'NetworkOnly',
          },
          {
            urlPattern: /^https:\/\/securetoken\.googleapis\.com\/.*/i,
            handler: 'NetworkOnly',
          },
          // The fonts.googleapis.com / fonts.gstatic.com rules that used to sit
          // here are gone: Assistant is self-hosted now (src/styles/_fonts.scss)
          // and its woff2 files are covered by the precache glob.
          {
            urlPattern: ({ request }) => request.destination === 'image',
            handler: 'CacheFirst',
            options: {
              cacheName: 'join-class-image-cache',
              expiration: { maxEntries: 100, maxAgeSeconds: 60 * 60 * 24 * 30 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
      devOptions: {
        enabled: false,
        type: 'module',
      },
      manifest: {
        id: '/class',
        name: 'WizCol Class',
        short_name: 'WizCol Class',
        description:
          'WizCol Class — learn, discuss and decide together in the classroom.',
        lang: 'he',
        dir: 'rtl',
        theme_color: '#88245c',
        background_color: '#88245c',
        display: 'standalone',
        display_override: ['standalone', 'minimal-ui', 'browser'],
        orientation: 'portrait',
        scope: '/',
        start_url: '/',
        categories: ['productivity', 'social', 'business'],
        icons: [
          {
            src: '/icons/icon-48.png?v=wc2',
            sizes: '48x48',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/icons/icon-72.png?v=wc2',
            sizes: '72x72',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/icons/icon-96.png?v=wc2',
            sizes: '96x96',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/icons/icon-128.png?v=wc2',
            sizes: '128x128',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/icons/icon-192.png?v=wc2',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/icons/icon-512.png?v=wc2',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/icons/icon-maskable-192.png?v=wc2',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'maskable',
          },
          {
            src: '/icons/icon-maskable-512.png?v=wc2',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
          {
            src: '/icons/apple-touch-icon.png?v=wc2',
            sizes: '180x180',
            type: 'image/png',
            purpose: 'any',
          },
        ],
      },
    }),
  ],

  build: {
    target: 'es2020',
    // Lower modern CSS for the oldest phones the classroom meets (Safari 13/14, Chrome 80):
    // esbuild rewrites `inset: 0` into top/right/bottom/left, so a fixed rating sheet keeps its
    // edges. With only the JS target above, `inset` shipped as written and those browsers ignored it.
    cssTarget: ['chrome80', 'safari13', 'firefox72'],
    outDir: 'dist',
    rollupOptions: {
      treeshake: {
        // shared-types only declares (types, schemas, enums, pure functions): a file nobody uses
        // here is left out whole, where Rollup alone keeps its enums in the student entry.
        moduleSideEffects: (id) => !id.includes('/packages/shared-types/'),
      },
      output: {
        manualChunks: {
          firebase: ['firebase/app', 'firebase/firestore', 'firebase/auth'],
        },
      },
    },
  },

  server: {
    port: 3017,
  },
});
