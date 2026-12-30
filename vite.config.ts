import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react-swc';
import svgr from 'vite-plugin-svgr';
import path from 'path';
import pkg from './package.json';
import { VitePWA } from 'vite-plugin-pwa';
import { visualizer } from 'rollup-plugin-visualizer';
import { firestoreReleaseTargetGuard } from './build-plugins/firestoreReleaseTargetGuard';

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
	const isTestMode = mode === 'testing';
	const isTestMinified = mode === 'test-minified';
	const isProdUnminified = mode === 'prod-unminified';

	return {
		envDir: './env',
		cacheDir: process.env.FREEDI_VITE_CACHE_DIR || 'node_modules/.vite',
		plugins: [
			react(),
			firestoreReleaseTargetGuard(),
			svgr({
				include: '**/*.svg?react',
			}),
			VitePWA({
				registerType: 'prompt', // Change from autoUpdate to prompt
				includeAssets: ['favicon.ico', 'robots.txt', 'icons/*.png'],
				manifest: false, // We're using our own manifest file
				strategies: 'injectManifest',
				srcDir: 'src',
				filename: 'sw.js',
				injectRegister: false, // We'll register the service worker manually
				workbox: {
					// Don't cache firebase messaging service worker
					globIgnores: ['firebase-messaging-sw.js'],
					// Don't force immediate updates
					clientsClaim: false,
					skipWaiting: false,
					// Set a very short cache expiration for any HTML or API content
					// This ensures users always get the newest version
					runtimeCaching: [
						{
							urlPattern: /\.(?:html)$/,
							handler: 'NetworkFirst',
							options: {
								cacheName: 'html-cache',
								expiration: {
									maxEntries: 10,
									maxAgeSeconds: 60 * 60, // Cache HTML for 1 hour instead of 1 minute
								},
							}
						},
						// Do NOT add a Firestore route here. The Firestore real-time Listen
						// channel is a streaming endpoint that breaks when intercepted by a
						// Workbox caching strategy. Let the Firestore SDK own its traffic.
						{
							urlPattern: /\.(?:js|css)$/,
							handler: 'StaleWhileRevalidate',
							options: {
								cacheName: 'static-resources',
								expiration: {
									maxEntries: 50,
									maxAgeSeconds: 60 * 60 * 24, // 24 hours for JS/CSS files
								}
							}
						}
					]
				},
				// Append our custom service worker code to the generated one
				injectManifest: {
					injectionPoint: null,
					additionalManifestEntries: [],
					maximumFileSizeToCacheInBytes: 5 * 1024 * 1024, // 5MB
				}
			}),
			// Bundle analysis: ANALYZE=1 npm run build → stats.html in project root
			...(process.env.ANALYZE
				? [visualizer({ filename: 'stats.html', gzipSize: true, brotliSize: true })]
				: []),
		],
		resolve: {
			alias: {
				'@': path.resolve(__dirname, './src'),
				'@freedi/shared-types': path.resolve(__dirname, './packages/shared-types/src'),
				'@freedi/shared-i18n': path.resolve(__dirname, './packages/shared-i18n/src'),
				'@freedi/shared-utils': path.resolve(__dirname, './packages/shared-utils/src'),
				'@freedi/event-core': path.resolve(__dirname, './packages/event-core/src'),
				'@freedi/shared-styles': path.resolve(__dirname, './packages/shared-styles/src'),
			},
		},
		optimizeDeps: {
      entries: ['index.html'],
			include: [
				'@tiptap/react',
				'@tiptap/starter-kit',
				'@tiptap/extension-placeholder',
			],
		},
		define: {
			'process.env.VITE_APP_VERSION': JSON.stringify(pkg.version),
			// Only expose environment variables that start with VITE_
			...Object.keys(process.env)
				.filter(key => key.startsWith('VITE_'))
				.reduce((env, key) => {
					env[`process.env.${key}`] = JSON.stringify(process.env[key]);

					return env;
				}, {} as Record<string, string>),
		},
		build: {
			minify: (!isTestMode && !isProdUnminified) || isTestMinified, // Minify unless test mode or prod-unminified
			sourcemap: (isTestMode && !isTestMinified) || isProdUnminified, // Sourcemaps for test (non-minified) and prod-unminified
			cssCodeSplit: true, // Per-chunk CSS: lazy screens' styles no longer block first paint
			rollupOptions: {
				// Suppress warnings from third-party libraries
				onwarn(warning, warn) {
					// Ignore PURE annotation warnings from react-flip-toolkit
					if (warning.code === 'INVALID_ANNOTATION' &&
						warning.message?.includes('react-flip-toolkit')) {
						return;
					}
					warn(warning);
				},
				output: {
					manualChunks: (id) => {
						// React core libraries and essential React dependencies
						// use-sync-external-store MUST be bundled with React to avoid initialization errors
						if (id.includes('node_modules/react/') ||
							id.includes('node_modules/react-dom/') ||
							id.includes('node_modules/use-sync-external-store') ||
							id.includes('node_modules/scheduler')) {
							return 'vendor-react';
						}
						if (id.includes('node_modules/react-router')) {
							return 'vendor-router';
						}
						// Firebase, split by when it is actually needed.
						// Login needs app + auth + app-check and nothing else; Firestore
						// is by far the largest piece and is useless until the visitor is
						// signed in and looking at data. Both names keep the
						// `vendor-firebase` prefix, which is what the Sentry b815 filter
						// matches on (see services/monitoring/sentry.ts).
						if (id.includes('node_modules/@firebase/firestore') ||
							id.includes('node_modules/firebase/firestore') ||
							id.includes('node_modules/@firebase/storage') ||
							id.includes('node_modules/firebase/storage') ||
							id.includes('node_modules/@firebase/functions') ||
							id.includes('node_modules/firebase/functions') ||
							id.includes('node_modules/@firebase/analytics') ||
							id.includes('node_modules/firebase/analytics') ||
							id.includes('node_modules/@firebase/messaging') ||
							id.includes('node_modules/firebase/messaging')) {
							return 'vendor-firebase-data';
						}
						if (id.includes('node_modules/firebase/') ||
							id.includes('node_modules/@firebase/')) {
							return 'vendor-firebase';
						}
						// Redux - state management
						if (id.includes('node_modules/@reduxjs/') ||
							id.includes('node_modules/react-redux/') ||
							id.includes('node_modules/redux')) {
							return 'vendor-redux';
						}
						// ReactFlow - only used in MindMap
						if (id.includes('node_modules/reactflow/') ||
							id.includes('node_modules/@reactflow/') ||
							id.includes('node_modules/dagre')) {
							return 'vendor-reactflow';
						}
						// TipTap editor - only used in suggestions
						if (id.includes('node_modules/@tiptap/') ||
							id.includes('node_modules/prosemirror')) {
							return 'vendor-editor';
						}
						// Sentry - error monitoring
						if (id.includes('node_modules/@sentry/')) {
							return 'vendor-sentry';
						}
						// Markdown renderer
						if (id.includes('node_modules/react-markdown') ||
							id.includes('node_modules/remark') ||
							id.includes('node_modules/unified') ||
							id.includes('node_modules/micromark')) {
							return 'vendor-markdown';
						}
					},
					assetFileNames: 'assets/[name]-[hash][extname]',
				},
			},
			chunkSizeWarningLimit: 500,
		},
	};
});
