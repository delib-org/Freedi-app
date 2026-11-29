/// <reference types="vitest/config" />
import { defineConfig } from 'vite';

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
	build: { target: 'es2020', outDir: 'dist' },
	server: { port: 3040 },
});
