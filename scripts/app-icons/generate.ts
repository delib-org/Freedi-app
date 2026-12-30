// From the repository root, run node --experimental-strip-types scripts/app-icons/generate.ts
// Reuse the image tooling installed by npm ci --prefix functions.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import sharp from '../../functions/node_modules/sharp/lib/index.js';
import { artwork, identities, type App } from './artwork.ts';

const sizes: number[] = [48, 72, 96, 128, 192, 512];

function write(path: string, data: Buffer | string): void {
	mkdirSync(dirname(path), { recursive: true });
	writeFileSync(path, data);
}

// A single PNG image in a Windows ICO directory.
function ico(image: Buffer, size: number): Buffer {
	const header: Buffer = Buffer.from([
		0,
		0,
		1,
		0,
		1,
		0,
		size,
		size,
		0,
		0,
		1,
		0,
		32,
		0,
		0,
		0,
		0,
		0,
		22,
		0,
		0,
		0,
	]);
	header.writeUInt32LE(image.length, 14);

	return Buffer.concat([header, image]);
}

function raster(svg: string, size: number): Promise<Buffer> {
	return sharp(Buffer.from(svg)).resize(size).removeAlpha().png({ compressionLevel: 9 }).toBuffer();
}

async function generate(app: App): Promise<void> {
	const root: string =
		app === 'wizcol' ? 'public' : app === 'chat' ? 'apps/chat/static' : `apps/${app}/public`;
	const svg: string = artwork(app);
	const logos: boolean = ['wizcol', 'sign', 'mass-consensus'].includes(app);
	const topLevel: boolean = ['agora', 'flow'].includes(app);

	write(`${root}/icons/launch.svg`, artwork(app, false, true));
	write(`${root}/${app === 'odyssey' ? 'assets/' : ''}favicon.svg`, svg);
	if (logos || ['studio', 'join', 'join-class', 'timer', 'tables'].includes(app))
		write(`${root}/favicon.ico`, ico(await raster(svg, 48), 48));
	if (app === 'wizcol') write('public/favicon.png', await raster(svg, 48));
	if (app === 'qr') write(`${root}/icon-256.png`, await raster(svg, 256));
	if (app === 'chat') write(`${root}/icons/wizcol-chat.svg`, svg);
	const apple: string = app === 'chat' ? 'wizcol-chat-180' : 'apple-touch-icon';
	write(`${root}/icons/${apple}.png`, await raster(svg, 180));

	for (const size of sizes) {
		const name: string = logos
			? `logo-${size}px`
			: app === 'chat'
				? `wizcol-chat-${size}`
				: `icon-${size}`;
		const file: string = `${root}/${topLevel ? '' : 'icons/'}${name}.png`;
		if (
			size < 192 &&
			!logos &&
			!['join', 'join-class', 'timer', 'tables'].includes(app) &&
			!(app === 'chat' && size === 48)
		)
			continue;
		const image: Buffer = await raster(svg, size);
		write(file, image);
		if (size >= 192) {
			if (app === 'wizcol') write(`public/icons/logo-${size}.png`, image);
			write(`${root}/icons/icon-maskable-${size}.png`, await raster(artwork(app, true), size));
		}
	}
}

for (const app of Object.keys(identities) as App[]) {
	try {
		await generate(app);
	} catch (cause: unknown) {
		throw new Error(`Icon generation failed for ${app}`, { cause });
	}
}
