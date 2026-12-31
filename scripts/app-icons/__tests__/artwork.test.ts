// Run with node --experimental-strip-types --test scripts/app-icons/__tests__/artwork.test.ts
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import sharp from '../../../functions/node_modules/sharp/lib/index.js';
import { artwork, identities, type App } from '../artwork.ts';

const apps: App[] = Object.keys(identities) as App[];
const read = (path: string): string => readFileSync(path, 'utf8');

test('each launcher has a unique colour and silhouette', (): void => {
	assert.equal(new Set(apps.map((app: App): string => identities[app][0])).size, apps.length);
	assert.equal(new Set(apps.map((app: App): string => identities[app][7])).size, apps.length);
});

for (const app of apps) {
	const base: string = app === 'wizcol' ? '.' : `apps/${app}`;
	const root: string = join(base, app === 'chat' ? 'static' : 'public');
	const next: boolean = existsSync(join(base, 'app/manifest.ts'));
	const config: string =
		[
			join(root, 'manifest.json'),
			join(root, 'manifest.webmanifest'),
			join(base, 'app/manifest.ts'),
			join(base, 'vite.config.ts'),
		].find(existsSync) ?? '';
	const html: string = read(
		join(base, next ? 'app/layout.tsx' : app === 'chat' ? 'src/app.html' : 'index.html'),
	);
	const splash: string = next
		? read(join(base, app === 'sign' ? 'app/loading.module.scss' : 'app/home.module.scss'))
		: html;
	const color: string = identities[app][0];

	test(`${app} uses its own artwork for launch, install and Apple touch icons`, (): void => {
		const manifest: string = read(config);
		assert.match(manifest, new RegExp(`background_color["']?:\\s*["']${color}`));
		assert.match(manifest, new RegExp(`theme_color["']?:\\s*["']${color}`));
		assert.ok(
			html.includes(color) && splash.includes(color) && splash.includes('/icons/launch.svg'),
		);
		assert.equal(read(join(root, 'icons/launch.svg')), artwork(app, false, true));
		assert.equal(
			read(join(root, app === 'odyssey' ? 'assets/favicon.svg' : 'favicon.svg')),
			artwork(app),
		);

		const apple: string = app === 'chat' ? 'wizcol-chat-180' : 'apple-touch-icon';
		assert.ok(html.includes(`/icons/${apple}.png?v=`));
		const sizes: Set<string> = new Set();
		const icons: RegExpMatchArray[] = Array.from(
			manifest.matchAll(
				/\bsrc["']?:\s*["']([^"']+\.png)(\?[^"']*)?["'],\s*["']?sizes["']?:\s*["'](\d+)x(\d+)/g,
			),
		);
		for (const [, path, version, width, height] of icons) {
			assert.ok(version, `Unversioned launcher URL: ${path}`);
			const png: Buffer = readFileSync(join(root, path));
			assert.equal(png.readUInt32BE(16), Number(width));
			assert.equal(png.readUInt32BE(20), Number(height));
			sizes.add((path.includes('maskable') ? 'mask-' : '') + width);
		}
		for (const size of ['192', '512', 'mask-192', 'mask-512']) assert.ok(sizes.has(size), size);
		const touch: Buffer = readFileSync(join(root, 'icons', apple + '.png'));
		assert.equal(touch.readUInt32BE(16), 180);
		assert.equal(touch.readUInt32BE(20), 180);
	});

	test(`${app} fits the maskable icon safe circle`, async (): Promise<void> => {
		const size: number = 512;
		const center: number = size / 2;
		const radius: number = size * 0.4;
		const alpha: Buffer = await sharp(Buffer.from(artwork(app, true, true)))
			.extractChannel('alpha')
			.raw()
			.toBuffer();
		for (let i: number = 0; i < alpha.length; i++) {
			if (!alpha[i]) continue;
			const distance: number = Math.hypot(
				(i % size) + 0.5 - center,
				Math.floor(i / size) + 0.5 - center,
			);
			assert.ok(distance <= radius);
		}
	});
}
