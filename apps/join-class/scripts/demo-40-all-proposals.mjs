// Demo: a class of 40 at "כל ההצעות" (all proposals). Checks that every phone is served
// proposals in batches of CLASS_BATCH_SIZE (6), picked by the Thompson/UCB sampler, and that
// a new batch arrives only after the current one is rated.
//
// Run it on an emulator of its own: 40 phones x 18 ratings queue 720 evaluation triggers, which
// a shared emulator with functions works through one at a time for many minutes. Firestore + Auth
// are enough here (the script stamps accessScope itself; without functions the aggregates stay 0,
// so the sampler's learning is covered by src/lib/classroom/__tests__/classOf40.test.ts instead):
//   firebase emulators:start -c firebase.alt.json --project freedi-test --only firestore,auth
//   cd apps/join-class && VITE_EMULATOR_AUTH_PORT=9109 VITE_EMULATOR_FIRESTORE_PORT=8091 npx vite --port 3047
//   JOIN_CLASS_URL=http://localhost:3047 E2E_AUTH_PORT=9109 E2E_FIRESTORE_PORT=8091 \
//     node scripts/demo-40-all-proposals.mjs
// Options (env): STUDENTS (40), PER_TABLE_PROPOSALS (2), WAVE (8 phones at once), HEADED=1.
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { AUTH_PORT, BASE_URL, FIRESTORE_PORT, PROJECT_ID } from './e2e-env.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const STUDENTS = Number(process.env.STUDENTS ?? 40);
const PER_TABLE = Number(process.env.PER_TABLE_PROPOSALS ?? 2);
const WAVE = Number(process.env.WAVE ?? 8);
const BATCH = 6;
const TIMEOUT = 30000;
const STEPS = [
	'waiting',
	'opening',
	'side',
	'tables',
	'tableTalk',
	'proposals',
	'allProposals',
	'vote',
	'summary',
];

const results = [];
const failures = [];
const check = (name, ok, detail = '') => {
	results.push({ name, ok, detail });
	if (!ok) failures.push(`${name} ${detail}`);
};

// ---- 1. a 40-student lesson, seated at tables of 4 ---------------------------------
console.info(`[demo] seeding ${STUDENTS} students (fs ${FIRESTORE_PORT}, auth ${AUTH_PORT})`);
execFileSync(
	'npx',
	[
		'tsx',
		join(HERE, 'seed-classroom.ts'),
		`--students=${STUDENTS}`,
		'--seated',
		'--tokens',
		'--step=0',
	],
	{ stdio: ['ignore', 'ignore', 'inherit'], cwd: join(HERE, '../../..'), env: process.env },
);
const seed = JSON.parse(readFileSync(join(HERE, '.seed-output.json'), 'utf8'));
const { mainId, challengeId } = seed;
const app = getApps()[0] ?? initializeApp({ projectId: PROJECT_ID });
const db = getFirestore(app);

// The questions get the scope the create trigger would stamp (the emulator's trigger queue can lag minutes)
for (const q of (await db.collection('statements').where('parentId', '==', mainId).get()).docs) {
	await q.ref.update({ accessScope: 'open' });
}

// PER_TABLE proposals per table, written by the table (its members are the co-authors), no ratings yet
const proposals = [];
const now = Date.now();
for (const table of seed.tables) {
	for (let k = 0; k < PER_TABLE; k++) {
		const author = table.memberUids[k % table.memberUids.length];
		const id = `demo-${mainId}-t${table.n}-${k + 1}`;
		const text = `Table ${table.n}, proposal ${k + 1}: idea number ${proposals.length + 1}`;
		proposals.push({ id, text, tableId: table.tableId, members: table.memberUids });
		await db.doc(`statements/${id}`).set({
			statementId: id,
			statement: text,
			statementType: 'option',
			parentId: challengeId,
			topParentId: mainId,
			parents: [mainId, challengeId],
			creatorId: author,
			creator: { uid: author, displayName: 'Student', email: '', photoURL: '', isAnonymous: true },
			createdAt: now - proposals.length * 1000,
			lastUpdate: now,
			consensus: 0,
			accessScope: 'open', // what the create trigger stamps on a lesson open to all
			classTable: { tableId: table.tableId, shared: true, coAuthors: table.memberUids },
		});
	}
}
await db.doc(`statements/${mainId}`).update({
	'statementSettings.lessonPlan': { steps: STEPS, stepIndex: STEPS.indexOf('allProposals') },
	'statementSettings.evaluationSettings.targetPopulation': STUDENTS,
	lastUpdate: Date.now(),
});
const textToId = new Map(proposals.map((p) => [p.text, p.id]));
const expectedPool = proposals.length - PER_TABLE; // the student's own table's proposals are not shown
console.info(
	`[demo] lesson ${mainId}: ${seed.tables.length} tables, ${proposals.length} proposals, each phone's pool ${expectedPool}`,
);

// ---- 2. every student's phone -------------------------------------------------------
const browser = await chromium.launch({ channel: 'chrome', headless: process.env.HEADED !== '1' });
const firstBatchServes = new Map(proposals.map((p) => [p.id, 0]));
const traces = new Map();

async function cardTexts(page) {
	return page.$$eval('[data-testid=all-proposals-card] .text-card__body', (els) =>
		[...new Set(els.map((e) => e.textContent?.trim() ?? ''))].filter((t) => t.startsWith('Table ')),
	);
}

async function runStudent(student, index) {
	const context = await browser.newContext({ viewport: { width: 390, height: 800 } });
	const page = await context.newPage();
	const errors = [];
	page.on('pageerror', (e) => errors.push(e.message));
	page.on('console', (msg) => {
		if (msg.type() === 'error') errors.push(msg.text().slice(0, 200));
	});
	const label = `student ${index + 1}`;
	try {
		await page.goto(`${BASE_URL}/`, { waitUntil: 'domcontentloaded' });
		await page.evaluate(async (token) => {
			const authMod = await import('/node_modules/.vite/deps/firebase_auth.js');
			const { auth } = await import('/src/lib/firebase.ts');
			await authMod.signInWithCustomToken(auth, token);
		}, student.customToken);
		await page.goto(`${BASE_URL}/m/${mainId}`, { waitUntil: 'domcontentloaded' });
		await page
			.getByTestId('all-proposals-card')
			.first()
			.waitFor({ state: 'visible', timeout: 3 * TIMEOUT });

		const own = new Set(proposals.filter((p) => p.members.includes(student.uid)).map((p) => p.id));
		const trace = [];
		const t0 = Date.now();
		traces.set(index, trace);
		const batches = [];
		let seen = [];
		for (let b = 0; ; b++) {
			// wait until the board holds more cards than before (a new batch), then read it
			await page.waitForFunction(
				(n) => document.querySelectorAll('[data-testid=all-proposals-card]').length > n,
				seen.length,
				{ timeout: TIMEOUT },
			);
			await page.waitForTimeout(400);
			const texts = await cardTexts(page);
			const fresh = texts.filter((t) => !seen.includes(t));
			const progress =
				(await page
					.getByTestId('all-proposals-progress')
					.textContent()
					.catch(() => '')) ?? '';
			trace.push(
				`${Date.now() - t0}ms cards=${texts.length} +${fresh.length} "${progress.trim()}"`,
			);
			batches.push(fresh.map((t) => textToId.get(t)));
			if (b === 0)
				for (const t of fresh)
					firstBatchServes.set(textToId.get(t), firstBatchServes.get(textToId.get(t)) + 1);
			seen = texts;
			// rate the new cards (a spread of faces, so the sampler has something to learn from)
			const cards = page.getByTestId('all-proposals-card');
			const count = await cards.count();
			for (let i = count - fresh.length; i < count; i++) {
				const face = 1 + ((index + i) % 5);
				await cards.nth(i).getByTestId(`all-proposals-face-${face}`).click();
			}
			if (seen.length >= expectedPool) break;
			// before the last card's rating lands, nothing new may be served early
		}
		await page
			.getByTestId('all-proposals-done')
			.waitFor({ state: 'visible', timeout: TIMEOUT })
			.catch(() => undefined);
		const done = await page
			.getByTestId('all-proposals-done')
			.isVisible()
			.catch(() => false);
		// the ratings must reach the server before the phone is put away
		let saved = 0;
		for (let tries = 0; tries < 60; tries++) {
			saved = (
				await db
					.collection('evaluations')
					.where('parentId', '==', challengeId)
					.where('evaluatorId', '==', student.uid)
					.get()
			).size;
			if (saved >= expectedPool) break;
			await page.waitForTimeout(500);
		}
		check(`${label}: ${saved}/${expectedPool} ratings saved on the server`, saved === expectedPool);
		const sizes = batches.map((b) => b.length);
		const sawOwn = batches.flat().some((id) => own.has(id));
		const dupes = batches.flat().length !== new Set(batches.flat()).size;
		const expectedSizes = [];
		for (let left = expectedPool; left > 0; left -= BATCH)
			expectedSizes.push(Math.min(BATCH, left));
		check(
			`${label}: batches ${sizes.join('+')}`,
			sizes.join() === expectedSizes.join(),
			`expected ${expectedSizes.join('+')}`,
		);
		check(`${label}: never shown its own table's proposals`, !sawOwn);
		check(`${label}: no proposal served twice`, !dupes);
		check(`${label}: "done" shown after rating all ${expectedPool}`, done);
		if (errors.length) check(`${label}: no page errors`, false, errors.join(' | '));
		if (index === 0)
			await page.screenshot({ path: join(tmpdir(), 'demo-40-student1.png'), fullPage: true });
	} catch (error) {
		check(`${label}: finished`, false, String(error).slice(0, 300));
		await page
			.screenshot({ path: join(tmpdir(), `demo-40-fail-s${index + 1}.png`) })
			.catch(() => undefined);
	} finally {
		await context.close();
	}
}

const started = Date.now();
for (let i = 0; i < seed.students.length; i += WAVE) {
	await Promise.all(seed.students.slice(i, i + WAVE).map((s, j) => runStudent(s, i + j)));
	console.info(
		`[demo] ${Math.min(i + WAVE, seed.students.length)}/${seed.students.length} phones done`,
	);
}
await browser.close();

// ---- 3. what the class as a whole did -------------------------------------------------
const evals = await db.collection('evaluations').where('parentId', '==', challengeId).get();
check(
	`ratings written: ${evals.size} (expected ${STUDENTS * expectedPool})`,
	evals.size === STUDENTS * expectedPool,
);
const serves = [...firstBatchServes.values()];
console.info("\n[demo] how often each proposal was in a phone's FIRST batch (sampler spread):");
for (const p of proposals)
	console.info(
		`  ${p.id.split('-').slice(-2).join('-')}  ${'#'.repeat(firstBatchServes.get(p.id))} ${firstBatchServes.get(p.id)}`,
	);
console.info(
	`  min ${Math.min(...serves)}, max ${Math.max(...serves)}, mean ${(serves.reduce((a, b) => a + b, 0) / serves.length).toFixed(1)}`,
);

const passed = results.filter((r) => r.ok).length;
console.info(
	`\n[demo] ${passed}/${results.length} checks passed in ${Math.round((Date.now() - started) / 1000)} s`,
);
for (const f of failures) console.info(`  FAIL ${f}`);
for (const [i, trace] of traces) {
	if (failures.some((f) => f.startsWith(`student ${i + 1}:`)))
		console.info(`  trace student ${i + 1}: ${trace.join(' | ')}`);
}
const agg = await db.collection('statements').where('parentId', '==', challengeId).get();
console.info(
	'[demo] evaluators per proposal on the server:',
	agg.docs.map((d) => d.data().evaluation?.numberOfEvaluators ?? 0).join(' '),
);
process.exit(failures.length ? 1 : 0);
