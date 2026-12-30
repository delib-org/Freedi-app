// A needs game to WATCH: the teacher's board, her private page and two students' phones in real
// windows, the other students without a screen. Every student acts at once, and the class stands
// still after each stage until the next line comes in the command file. The mix and the checks are
// real; the students and their sentences are made up. Emulators only (needs-e2e.mjs).
//
//   E2E_HEADED=1 node scripts/walk-needs-game.mjs --go=<file>    then: echo next >> <file>
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { BASE_URL } from './e2e-env.mjs';
import { openNeedsE2e } from './needs-e2e.mjs';

const pathOf = (path) => fileURLToPath(new URL(path, import.meta.url));
const PHONE = '../node_modules/.cache/needs-phone.mjs';
await build({
	entryPoints: [pathOf('./needs-phone.mjs')],
	outfile: pathOf(PHONE),
	bundle: true,
	platform: 'node',
	format: 'esm',
	external: ['firebase/*'],
	logLevel: 'error',
});
const { openPhone } = await import(PHONE);

const GO = process.argv.find((arg) => arg.startsWith('--go='))?.split('=')[1];
if (!GO) throw new Error('--go=<file> is required');
writeFileSync(GO, '');

/** Long enough that no stage ends by itself while it is watched. */
const HOUR = 3600;
const WAIT = 60_000;
const SECONDS = {
	'waiting.countdown': 3,
	'opening.watch': 5,
	'side.choose': HOUR,
	'tables.seat': 5,
	'needs.explain': HOUR,
	'needs.round': HOUR,
	'needs.write': HOUR,
	'needsPick.review': HOUR,
	'needsPick.pick': HOUR,
	'groupProposal.round': HOUR,
	'groupProposal.write': HOUR,
	'rate.rate': HOUR,
	'rate.improve': HOUR,
	'rate.rateAgain': HOUR,
	'results.talk': HOUR,
};
const NAMES = ['דנה', 'יואב', 'מאיה', 'עומר', 'טל', 'רותם'];
const NEEDS = [
	'זמן קבוע לכדורגל',
	'תור הוגן למגרש',
	'להרגיש בטוחים מכדורים',
	'משחקים אחרים חוץ מכדורגל',
	'לא לריב בכל הפסקה',
	'שגם הקטנים ישחקו',
];
const BEST = 'חצי מגרש לכדורגל לפי תור קבוע, וחצי למשחקים אחרים.';
const BEST_AGAIN =
	'חצי מגרש לכדורגל לפי תור קבוע, וחצי למשחקים אחרים. תורן מכל כיתה שומר על הכללים.';
const JOKE = 'חחחחח בננה בננה לול אין לי מושג';
const FIXED = 'פינה שקטה עם ספסלים ליד הגדר, ורשת שעוצרת כדורים.';
const OTHERS = ['כל יום כיתה אחרת מקבלת את המגרש.', 'הקטנים משחקים בהפסקה הראשונה.'];
const FACE = (text) => {
	if (text === BEST) return 0.5;
	if (text === BEST_AGAIN) return 1;
	if (text === FIXED) return 0.5;

	return text === OTHERS[0] ? 0 : -0.5;
};

const { mainId, db, joinPhone, openTeacher, readGame } = await openNeedsE2e({
	seconds: SECONDS,
	extra: { settings: { tableSize: 2, speakSeconds: 120 } },
});
const pause = (ms) => new Promise((done) => setTimeout(done, ms));
const everyone = (phones, act) => Promise.all(phones.map(act));

async function place(page, left, top, width, height) {
	const cdp = await page.context().newCDPSession(page);
	const { windowId } = await cdp.send('Browser.getWindowForTarget');
	await cdp.send('Browser.setWindowBounds', { windowId, bounds: { left, top, width, height } });
}

const teacher = await openTeacher({ width: 1180, height: 700 });
await place(teacher, 0, 30, 1180, 790);
// Her private page in a window of its own, under the board.
const own = await openTeacher({ width: 1180, height: 440 });
await own.goto(`${BASE_URL}/t/${mainId}?view=texts`, { waitUntil: 'domcontentloaded' });
await place(own, 0, 835, 1180, 530);
const noa = await joinPhone('נועה');
await place(noa, 1190, 30, 500, 940);
const avi = await joinPhone('אבי');
await place(avi, 1700, 30, 500, 940);
const phones = await Promise.all(NAMES.map((name) => openPhone(mainId, name)));
const arrive = (at) =>
	everyone(phones, (p) =>
		p.until(() => (Array.isArray(at) ? at.includes(p.at()) : p.at() === at), String(at), WAIT),
	);
await arrive('waiting.wait');
await everyone(phones, (p) => p.wake());

const primary = async () => {
	await teacher.waitForFunction(
		() => {
			const button = document.querySelector('[data-testid="needs-primary"]');

			return button && !button.disabled && button.getAttribute('aria-disabled') !== 'true';
		},
		undefined,
		{ timeout: WAIT },
	);
	await teacher.getByTestId('needs-primary').click();
	const go = teacher.getByTestId('needs-peek-go');
	if (await go.isVisible().catch(() => false)) await go.click();
};
const call = (p, action) =>
	p.floor(action, p.seen.game.partIndex).catch((error) => ({ ok: false, reason: error.message }));

/** Everyone in a group speaks, one after the other, without waiting for the clock. */
async function speakAll(pages) {
	const byTable = new Map();
	for (const p of phones) byTable.set(p.seen.tableId, [...(byTable.get(p.seen.tableId) ?? []), p]);
	const onScreen = async (page) => {
		const take = page.getByTestId('floor-take');
		if (!(await take.isVisible().catch(() => false))) return;
		await take.click({ timeout: WAIT });
		await pause(2_500);
		await page.getByTestId('floor-finish').click({ timeout: WAIT });
	};
	await everyone(pages, (page) => onScreen(page).catch(() => undefined));
	await everyone([...byTable.values()], async (group) => {
		for (const p of group) await call(p, 'skipTurn');
	});
}

const tablesOf = async () =>
	(await db.collection('classTables').where('mainId', '==', mainId).get()).docs.map((d) =>
		d.data(),
	);
const uidOf = async (name) =>
	(await db.collection('statementsSubscribe').where('statementId', '==', mainId).get()).docs
		.map((d) => d.data())
		.find(({ user }) => user?.displayName === name)?.userId;
const proposalOf = async (tableId) => (await db.doc(`classGroupProposals/${tableId}`).get()).data();

/** Types with the pen on a real phone; whoever holds the pen passes it first. */
async function writeOnScreen(page, { tableId }, text) {
	const take = page.getByTestId('pen-take');
	const field = page.getByTestId('ours-text');
	await take.or(field).first().waitFor({ timeout: WAIT });
	if (await take.isVisible().catch(() => false)) await take.click();
	await page.waitForFunction(
		() => {
			const box = document.querySelector('[data-testid="ours-text"]');

			return box && box.matches('textarea:not([readonly]):not([disabled])');
		},
		undefined,
		{ timeout: WAIT },
	);
	await field.fill(text);
	await page.getByTestId('ours-send').click({ timeout: WAIT });
	for (let i = 0; i < 100; i++) {
		if ((await proposalOf(tableId))?.sent?.body.text === text) return;
		await pause(200);
	}
	throw new Error(`not sent: ${text}`);
}

async function rateHeadless(at, needIds) {
	const open = () => phones[0].at() === at;
	await everyone(phones, async (p, i) => {
		await p
			.until(
				() => p.seen.ratings?.cards.some(({ round }) => at === 'rate.rate' || round === 2),
				'a set',
				15_000,
			)
			.catch(() => p.rateSet());
		await p.rateHand(
			({ body }) => FACE(body.text),
			open,
			async (card) => {
				if (at !== 'rate.rate') return;
				await p.markMissing(card.key, needIds[card.body.text === BEST ? 1 : i % needIds.length]);
			},
		);
	});
}

async function rateOnScreen(page, marks) {
	const cards = page.getByTestId('rate-list').getByTestId('rate-card');
	await cards.first().waitFor({ timeout: WAIT });
	const count = await cards.count();
	for (let i = 0; i < count; i++) {
		const face = cards.nth(i).getByTestId(`rate-face-${[5, 4, 3][i % 3]}`);
		await face.scrollIntoViewIfNeeded();
		await page.waitForFunction((button) => !button.disabled, await face.elementHandle(), {
			timeout: WAIT,
		});
		await face.click();
		if (marks && i === 0) {
			await cards.first().getByTestId('missing-ask').click();
			await cards.first().getByTestId('missing-choice').nth(1).click();
		}
		await pause(500);
	}
}

let noaTable;
let aviTable;
let needIds = [];

const STAGES = [
	['joined: names on the board', async () => undefined],
	[
		'opening, then everyone chooses a side',
		async () => {
			await primary();
			await arrive('side.choose');
			await everyone(phones, (p, i) => p.chooseSide([0, 25, 75, 100, 25, 75][i]));
			for (const page of [noa, avi])
				await page.getByTestId('side-confirm').click({ timeout: WAIT });
		},
	],
	[
		'groups of two, then "need or solution?"',
		async () => {
			await primary();
			await arrive('needs.explain');
			await everyone(phones, (p) => p.until(() => p.seen.table, 'a group', WAIT));
			const tables = await tablesOf();
			const at = (uid) => tables.find(({ memberUids }) => memberUids.includes(uid));
			[noaTable, aviTable] = [at(await uidOf('נועה')), at(await uidOf('אבי'))];
			console.info(
				`groups: ${tables.length}; same group: ${noaTable.tableId === aviTable.tableId}`,
			);
		},
	],
	[
		'the talk: Noa pressed "I want to speak"',
		async () => {
			await primary();
			await arrive('needs.round');
			await noa.getByTestId('floor-take').click({ timeout: WAIT });
		},
	],
	[
		'everyone spoke; the groups write their needs ahead of the class',
		async () => {
			await noa
				.getByTestId('floor-finish')
				.click({ timeout: WAIT })
				.catch(() => undefined);
			await speakAll([avi]);
			const need = async (page, text) => {
				await page.getByTestId('need-text').fill(text, { timeout: WAIT });
				await page.getByTestId('need-send').click();
			};
			await Promise.all([
				need(noa, 'אני צריכה מקום שקט לקרוא בו'),
				need(avi, 'אני צריך תור הוגן לכולם'),
				everyone(phones, (p, i) => p.sendNeed(NEEDS[i])),
			]);
		},
	],
	[
		'the AI joins the needs; the teacher reads them',
		async () => {
			if ((await readGame()).partIndex < 2) await primary();
			await arrive('needs.write');
			await primary();
			await teacher.getByTestId('needs-review').waitFor({ timeout: 90_000 });
		},
	],
	[
		'each student chooses three needs',
		async () => {
			await primary();
			await arrive('needsPick.pick');
			needIds = (await readGame()).needs.map(({ needId }) => needId);
			await everyone(phones, (p, i) =>
				p.pick([0, 1, 2].map((n) => needIds[(i + n) % needIds.length])),
			);
			for (const page of [noa, avi])
				for (const n of [2, 0, 1]) {
					await page
						.getByTestId('need-row')
						.nth(n)
						.click({ timeout: 3_000 })
						.catch(() => undefined);
					await pause(400);
				}
		},
	],
	[
		"the groups talk and write a proposal; Avi's group sends a joke",
		async () => {
			await primary();
			await arrive('groupProposal.round');
			await speakAll([noa, avi]);
			await primary().catch(() => undefined);
			await arrive('groupProposal.write');
			await everyone(phones, (p) => p.watchProposal());
			const onScreen = [noaTable.tableId, aviTable.tableId];
			const writers = [...new Map(phones.map((p) => [p.seen.tableId, p])).values()].filter(
				(p) => !onScreen.includes(p.seen.tableId),
			);
			await everyone(writers, async (p, i) => {
				await p.takePen();
				await p.saveDraft(OTHERS[i % OTHERS.length]);
				await p.send(OTHERS[i % OTHERS.length]);
			});
			await writeOnScreen(noa, noaTable, BEST);
			if (noaTable.tableId !== aviTable.tableId) await writeOnScreen(avi, aviTable, JOKE);
		},
	],
	[
		'STOP 1: the teacher reads; her private page is open below the board',
		async () => {
			await primary();
			await arrive('rate.teacherRead');
			await own.goto(`${BASE_URL}/t/${mainId}?view=texts`, { waitUntil: 'domcontentloaded' });
			await own.getByTestId('check-list').waitFor({ timeout: WAIT });
			await own.bringToFront();
		},
	],
	[
		"she sent the joke back; Avi's group wrote again, and she let it in",
		async () => {
			const row = own.getByTestId('check-item').filter({ hasText: 'בננה' });
			await row.waitFor({ timeout: WAIT });
			await row.getByTestId('check-return').click();
			await avi.getByTestId('check-returned').waitFor({ timeout: WAIT });
			await pause(2_500);
			await writeOnScreen(avi, aviTable, FIXED);
			const again = own.getByTestId('check-item').filter({ hasText: 'ספסלים' });
			await again.getByTestId('check-approve').click({ timeout: WAIT });
		},
	],
	[
		'first rating: five faces, and which need is missing',
		async () => {
			await teacher.bringToFront();
			await primary();
			await arrive('rate.rate');
			await everyone(phones, (p) => p.watchRatings());
			await Promise.all([
				rateHeadless('rate.rate', needIds),
				rateOnScreen(noa, true),
				rateOnScreen(avi, true),
			]);
		},
	],
	[
		"improving: each group sees what is missing; Noa's group sent a better text",
		async () => {
			await primary();
			await arrive('rate.improve');
			await noa.getByTestId('marks-panel').waitFor({ timeout: WAIT });
			await pause(3_000);
			await writeOnScreen(noa, noaTable, BEST_AGAIN);
		},
	],
	[
		'STOP 2 (new): the clock stands, nobody rates, the teacher reads the new text',
		async () => {
			await primary();
			await arrive('rate.teacherRead');
			await own.bringToFront();
			await own.reload({ waitUntil: 'domcontentloaded' });
		},
	],
	[
		'second rating: the texts are fixed',
		async () => {
			await teacher.bringToFront();
			await primary();
			await arrive('rate.rateAgain');
			const before = JSON.stringify(await proposalOf(noaTable.tableId));
			await Promise.all([
				rateHeadless('rate.rateAgain', needIds),
				rateOnScreen(avi, false).catch(() => undefined),
			]);
			console.info(
				`text unchanged: ${before === JSON.stringify(await proposalOf(noaTable.tableId))}`,
			);
		},
	],
	[
		'results: the podium is closed',
		async () => {
			await primary();
			await arrive('results.talk');
			await teacher.getByTestId('stage-outcome').waitFor({ timeout: WAIT });
		},
	],
	...[1, 2, 3].map((n) => [
		`the podium: press ${n}`,
		async () => {
			const steps = await teacher.getByTestId('podium-step').count();
			if (n > steps) return;
			await primary();
			await pause(3_500);
		},
	]),
	['the end of the lesson', async () => undefined],
];

const asked = () =>
	existsSync(GO)
		? readFileSync(GO, 'utf8')
				.split('\n')
				.filter((line) => line.trim()).length
		: 0;
for (let n = 0; n < STAGES.length; n++) {
	while (asked() < n) await pause(250);
	const [name, run] = STAGES[n];
	const started = Date.now();
	try {
		await run();
		console.info(
			`READY ${n + 1}/${STAGES.length}  ${name}  (${Math.round((Date.now() - started) / 1000)} s)`,
		);
	} catch (error) {
		console.info(
			`STUCK ${n + 1}/${STAGES.length}  ${name}: ${String(error).split('\n')[0]} at ${phones[0].at()}`,
		);
	}
}
while (asked() < STAGES.length) await pause(500);
process.exit(0);
