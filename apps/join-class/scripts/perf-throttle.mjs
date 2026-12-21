// Slow-4G + 4x CPU throttled load of the student entry, IA section 9b.
//
// What it measures: from the first request to the FIRST SCREEN OF THE GAME, the moment a student
// can act (the name form or the step), not to "the code resolved". That needs a real lesson, so
// seed one first and give its code.
//
//   # 1. your own emulators (never the default suite another lane may be using), then seed a lesson:
//   FIRESTORE_EMULATOR_HOST=localhost:8135 FIREBASE_AUTH_EMULATOR_HOST=localhost:9135 GCLOUD_PROJECT=freedi-test \
//     npx tsx apps/join-class/scripts/seed-classroom.ts --step=0 --students=2   # from the repo root; prints classCode and mainId
//   # 2. build the app against those emulators, into a scratch dir:
//   VITE_EMULATOR_AUTH_PORT=9135 VITE_EMULATOR_FIRESTORE_PORT=8135 \
//     VITE_EMULATOR_DATABASE_PORT=9035 VITE_EMULATOR_FUNCTIONS_PORT=5035 \
//     npx vite build --outDir /tmp/join-class-perf
//   # 3. measure:
//   node scripts/perf-throttle.mjs --dist=/tmp/join-class-perf --code=<classCode> [--runs=5]
//   node scripts/perf-throttle.mjs --dist=... --mid=<mainId>     # a link / QR entry instead of a code
//
// Serves the dist over localhost WITH gzip (like Firebase Hosting; vite preview does not compress,
// which would triple the bytes), throttles through the Chrome DevTools Protocol (Lighthouse's
// "slow 4G": 1.6 Mbps down, 750 kbps up, 150 ms RTT, CPU x4) and prints the median of N cold-cache
// runs:
//   FCP, LCP         PerformanceObserver paint / largest-contentful-paint
//   firstScreen      `<html data-entry="ready">`: the app's own entry trace says a screen of the game
//                    is on the page (lib/entryTrace.ts). The per-stage times come from the same trace.
//   transferred      encoded bytes over the wire up to the first screen
// The emulators are NOT throttled (only the page is), so a function cold start and a real round
// trip to me-west1 are not in these numbers: see "not yet measured" in docs/performance/join-class.md.
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { extname, join, resolve } from 'node:path';
import { chromium } from '@playwright/test';

const arg = (name, fallback) =>
	process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] ?? fallback;
const DIST = resolve(arg('dist', 'dist'));
const RUNS = Number(arg('runs', '5'));
const CODE = arg('code', '');
const MID = arg('mid', '');
const PORT = Number(arg('port', '3036'));
const KBIT = 1024;
const BITS_PER_BYTE = 8;
const SLOW_4G = {
	offline: false,
	latency: 150,
	downloadThroughput: (1.6 * KBIT * KBIT) / BITS_PER_BYTE,
	uploadThroughput: (750 * KBIT) / BITS_PER_BYTE,
};
const CPU_SLOWDOWN = 4;
const FIRST_SCREEN_TIMEOUT = 180000;
const STAGE_ORDER = ['scriptStart', 'languageReady', 'appCheck', 'signedIn', 'codeResolved', 'lessonRead', 'firstStepScreen'];
const MIME = {
	'.html': 'text/html; charset=utf-8',
	'.js': 'text/javascript',
	'.css': 'text/css',
	'.woff2': 'font/woff2',
	'.svg': 'image/svg+xml',
	'.png': 'image/png',
	'.webp': 'image/webp',
	'.json': 'application/json',
	'.webmanifest': 'application/manifest+json',
};

if (!CODE && !MID) {
	console.error('[perf-throttle] give --code=<six digits of a seeded lesson> or --mid=<lesson id>; see the top of this file');
	process.exit(1);
}

if (!existsSync(join(DIST, 'index.html'))) {
	console.error(`[perf-throttle] ${DIST}/index.html not found`);
	process.exit(1);
}

const server = createServer((req, res) => {
	const path = decodeURIComponent((req.url ?? '/').split('?')[0]);
	let file = join(DIST, path);
	if (!file.startsWith(DIST) || !existsSync(file) || statSync(file).isDirectory()) {
		file = join(DIST, 'index.html'); // SPA fallback
	}
	const body = readFileSync(file);
	const type = MIME[extname(file)] ?? 'application/octet-stream';
	const compressible = /^(text|application\/(json|manifest))|javascript|svg/.test(type);
	const headers = { 'content-type': type, 'cache-control': 'no-store' };
	if (compressible) {
		res.writeHead(200, { ...headers, 'content-encoding': 'gzip' });
		res.end(gzipSync(body, { level: 6 }));
	} else {
		res.writeHead(200, headers);
		res.end(body);
	}
});
await new Promise((ok) => server.listen(PORT, ok));

const median = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

async function oneRun(browser) {
	const context = await browser.newContext({ viewport: { width: 390, height: 800 }, serviceWorkers: 'block' });
	const page = await context.newPage();
	const cdp = await context.newCDPSession(page);
	await cdp.send('Network.enable');
	await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
	await cdp.send('Network.emulateNetworkConditions', SLOW_4G);
	await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU_SLOWDOWN });
	let bytes = 0;
	cdp.on('Network.loadingFinished', (e) => {
		bytes += e.encodedDataLength;
	});
	await page.addInitScript(() => {
		window.__perf = { fcp: 0, lcp: 0 };
		new PerformanceObserver((list) => {
			for (const entry of list.getEntries()) {
				if (entry.name === 'first-contentful-paint') window.__perf.fcp = entry.startTime;
			}
		}).observe({ type: 'paint', buffered: true });
		new PerformanceObserver((list) => {
			for (const entry of list.getEntries()) window.__perf.lcp = entry.startTime;
		}).observe({ type: 'largest-contentful-paint', buffered: true });
	});
	const start = Date.now();
	await page.goto(`http://localhost:${PORT}${MID ? `/m/${MID}` : `/c/${CODE}`}`, { waitUntil: 'commit' });
	// ready = the app says a screen of the game is on the page; a failed entry is an error, not a number
	await page.waitForFunction(() => document.documentElement.dataset.entry !== undefined, null, {
		timeout: FIRST_SCREEN_TIMEOUT,
	});
	const firstScreen = Date.now() - start;
	const kb = bytes / 1000;
	const perf = await page.evaluate(() => ({
		...window.__perf,
		entry: document.documentElement.dataset.entry,
		trace: JSON.parse(document.documentElement.dataset.entryTrace ?? '{}'),
	}));
	await context.close();
	if (perf.entry !== 'ready') {
		throw new Error(`the entry did not reach a screen: ${JSON.stringify(perf.trace)}`);
	}

	return { fcp: perf.fcp, lcp: perf.lcp, firstScreen, kb, stages: perf.trace.stages ?? {}, appCheck: perf.trace.appCheck };
}

// --channel=chrome uses the installed Google Chrome when Playwright's own Chromium is not downloaded
const CHANNEL = arg('channel', '');
const browser = await chromium.launch(CHANNEL ? { channel: CHANNEL } : {});
const runs = [];
try {
	for (let i = 0; i < RUNS; i += 1) {
		const run = await oneRun(browser);
		runs.push(run);
		console.info(
			`[perf-throttle] run ${i + 1}: FCP ${run.fcp.toFixed(0)} ms, LCP ${run.lcp.toFixed(0)} ms, firstScreen ${run.firstScreen} ms, ${run.kb.toFixed(0)} kB`,
		);
	}
} finally {
	await browser.close();
	server.close();
}
console.info(
	`[perf-throttle] MEDIAN of ${RUNS} (slow 4G, CPU x${CPU_SLOWDOWN}, cold cache): ` +
		`FCP ${median(runs.map((r) => r.fcp)).toFixed(0)} ms, LCP ${median(runs.map((r) => r.lcp)).toFixed(0)} ms, ` +
		`firstScreen ${median(runs.map((r) => r.firstScreen))} ms, transferred ${median(runs.map((r) => r.kb)).toFixed(0)} kB`,
);
console.info('[perf-throttle] median per stage, ms since the page started:');
for (const stage of STAGE_ORDER) {
	const values = runs.map((r) => r.stages[stage]).filter((v) => typeof v === 'number');
	if (values.length > 0) console.info(`  ${stage.padEnd(16)} ${median(values)}  (${values.length}/${RUNS} runs)`);
}
console.info(`[perf-throttle] App Check outcomes: ${runs.map((r) => r.appCheck ?? 'none').join(', ')}`);
