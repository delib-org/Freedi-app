// Serves DragTest.html to phones on the same Wi-Fi and keeps their answers (Phase 0d, throwaway).
//   node docs/design/class-needs-game/drag-test-server.mjs            serve, print the address
//   node docs/design/class-needs-game/drag-test-server.mjs --summary  print the results so far
import { createServer } from 'node:http';
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const RESULTS = join(HERE, 'drag-test-results.jsonl');
const PORT = Number(process.env.PORT ?? 3055);
const MAX_BODY = 100_000;
const FAILS = ['wrong', 'missed', 'cancelled', 'tapInsteadOfDrag', 'gaveUp'];

function deviceOf(ua) {
	const android = ua.match(/Android [\d.]+; ([^);]+)/);
	if (android) return android[1];

	return ua.match(/iPhone|iPad/)?.[0] ?? 'other';
}

function summary() {
	if (!existsSync(RESULTS)) return console.info('No results yet.');
	const runs = readFileSync(RESULTS, 'utf8').trim().split('\n').map((line) => JSON.parse(line));
	console.info(`${runs.length} phones: ${runs.map((r) => deviceOf(r.ua)).join(', ')}`);
	const rows = ['cards', 'tray', 'tap'].map((mode) => {
		const attempts = runs.flatMap((r) => r.attempts.filter((a) => a.mode === mode));
		const count = (result) => attempts.filter((a) => a.result === result).length;
		const first = runs.flatMap((r) => [0, 1, 2].map((t) => r.attempts.find((a) => a.mode === mode && a.task === t))).filter(Boolean);
		const troubled = runs.filter((r) => r.attempts.filter((a) => a.mode === mode && a.result !== 'right').length >= 2).length;
		const times = attempts.filter((a) => a.result === 'right').map((a) => a.ms).sort((a, b) => a - b);

		return {
			mode,
			firstTryRight: `${Math.round((100 * first.filter((a) => a.result === 'right').length) / Math.max(1, first.length))}%`,
			...Object.fromEntries(FAILS.map((f) => [f, count(f)])),
			phonesInTrouble: `${troubled}/${runs.length}`,
			medianMs: times[Math.floor(times.length / 2)] ?? '-',
			votedEasiest: runs.filter((r) => r.easiest === mode).length,
		};
	});
	console.table(rows);
	console.info('Rule from the plan: if drag troubles more than 1 phone in 10, tap leads and drag is the extra.');
}

if (process.argv.includes('--summary')) {
	summary();
} else {
	createServer((req, res) => {
		if (req.method === 'POST' && req.url === '/result') {
			let body = '';
			req.on('data', (chunk) => {
				body += chunk;
				if (body.length > MAX_BODY) req.destroy();
			});
			req.on('end', () => {
				try {
					appendFileSync(RESULTS, `${JSON.stringify(JSON.parse(body))}\n`);
					res.writeHead(204).end();
				} catch {
					res.writeHead(400).end();
				}
			});

			return;
		}
		res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
		res.end(readFileSync(join(HERE, 'DragTest.html')));
	}).listen(PORT, () => {
		const lan = Object.values(networkInterfaces()).flat().filter((n) => n && n.family === 'IPv4' && !n.internal);
		for (const n of lan) console.info(`Open on the phones: http://${n.address}:${PORT}`);
	});
}
