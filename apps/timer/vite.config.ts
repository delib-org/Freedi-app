/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
	test: {
		globals: true,
		environment: 'node',
		include: ['src/**/*.test.ts'],
	},
	css: {
		preprocessorOptions: {
			scss: { api: 'modern-compiler' },
		},
	},
	plugins: [
		VitePWA({
			// A new deploy installs in the background and takes over on the next load.
			registerType: 'autoUpdate',
			// Registered by hand in src/index.ts so a browser that refuses
			// service workers cannot raise an unhandled rejection.
			injectRegister: false,
			includeAssets: ['favicon.ico', 'favicon.svg', 'icons/apple-touch-icon.png', 'brand/wizcol-logo-glow.webp'],
			workbox: {
				// No backend: the whole app, fonts and logo included, works offline.
				globPatterns: ['**/*.{js,css,html,woff2,webp,png,svg,ico}'],
				globIgnores: ['**/*.map'],
				cleanupOutdatedCaches: true,
				clientsClaim: true,
				skipWaiting: true,
				navigateFallback: '/index.html',
				navigateFallbackDenylist: [/^\/__\//],
			},
			devOptions: { enabled: false },
			manifest: {
				id: '/',
				name: 'WizCol Timer',
				short_name: 'Timer',
				description: 'WizCol Timer: equal speaking turns for every voice.',
				lang: 'he',
				dir: 'auto',
				theme_color: '#ad2639',
				background_color: '#ad2639',
				display: 'standalone',
				orientation: 'any',
				scope: '/',
				start_url: '/',
				categories: ['productivity', 'utilities'],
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
	build: { target: 'es2020', outDir: 'dist' },
	server: { port: 3041 },
});
