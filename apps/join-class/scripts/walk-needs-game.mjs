// A needs game to WATCH: the teacher's board and two students' phones in real windows, the
// other students without a screen. Every student acts at once, and the class stands
// still after each stage until the next line comes in the command file. The mix and the checks are
// real; the students and their sentences are made up. Emulators only (needs-e2e.mjs).
//
//   --shots=<folder> keeps a picture of the three screens after each stage.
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
const SHOTS = process.argv.find((arg) => arg.startsWith('--shots='))?.split('=')[1];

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
	'שיהיה לי זמן לשחק כדורגל',
	'תור הוגן למגרש',
	'להרגיש בטוחים מכדורים',
	'משחקים אחרים חוץ מכדורגל',
	'לא לריב בכל הפסקה',
	'שגם הקטנים ישחקו',
];
const BEST = 'חצי מגרש לכדורגל לפי תור קבוע, וחצי למשחקים אחרים.';
const BEST_AGAIN =
	'חצי מגרש לכדורגל לפי תור קבוע, וחצי למשחקים אחרים. תורן מכל כיתה שומר על הכללים.';
/** By a student who is no window: what they would tell Noa's group. */
const COMMENTS = ['מי שומר שהתור באמת קבוע?', 'כדאי שיהיה תורן מכל כיתה', 'ומה כשיורד גשם?'];
const INSULT = 'שהאידיוטים מכיתה ח לא יפריעו לי';
const SOLUTION = 'לקנות עוד כדורים';
const VAGUE = 'שיהיה טוב לכולם ושכולם יהיו מרוצים.';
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

const teacher = await openTeacher({ width: 1180, height: 910 });
await place(teacher, 0, 30, 1180, 1000);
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
async function writeOnScreen(page, { tableId }, text, isBlocked = false) {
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
	if (isBlocked) return page.getByTestId('refused-text').waitFor({ timeout: WAIT });
	for (let i = 0; i < 100; i++) {
		if ((await proposalOf(tableId))?.sent?.body.text === text) return;
		await pause(200);
	}
	throw new Error(`not sent: ${text}`);
}

/** The tab goes to the back, or comes to the front again, as the phone's browser would say it. */
const setSeen = (page, seen) =>
	page.evaluate(
		(state) => {
			Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
			document.dispatchEvent(new Event('visibilitychange'));
		},
		seen ? 'visible' : 'hidden',
	);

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
				if (card.body.text === BEST && COMMENTS[i]) await p.comment(card.key, COMMENTS[i]);
			},
		);
	});
}

async function rateOnScreen(page, marks, comment) {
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
			await cards.first().getByTestId('comment-text').fill(comment);
			await cards.first().getByTestId('comment-send').click();
			await cards.first().getByTestId('comment-sent').waitFor({ timeout: WAIT });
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
		'Avi left the game: the name is on the board',
		async () => {
			await setSeen(avi, false);
			await teacher.getByTestId('away-strip').getByText('אבי').waitFor({ timeout: WAIT });
		},
	],
	[
		'Avi is back: the name is gone, and the phone says that it was there',
		async () => {
			await setSeen(avi, true);
			await avi.getByTestId('away-notice').waitFor({ timeout: WAIT });
			await teacher.getByTestId('away-strip').waitFor({ state: 'hidden', timeout: WAIT });
		},
	],
	[
		'writing needs: Avi wrote an insult (red), Noa wrote a solution (advice)',
		async () => {
			await noa
				.getByTestId('floor-finish')
				.click({ timeout: WAIT })
				.catch(() => undefined);
			await speakAll([avi]);
			const need = async (page, text, answer) => {
				await page.getByTestId('need-text').fill(text, { timeout: WAIT });
				await page.getByTestId('need-send').click();
				await page.getByTestId(answer).waitFor({ timeout: WAIT });
			};
			await Promise.all([
				need(noa, SOLUTION, 'need-advice'),
				need(avi, INSULT, 'refused-text'),
				everyone(phones, (p, i) => p.sendNeed(NEEDS[i])),
			]);
		},
	],
	[
		'both fixed it: Noa took the suggested need, Avi wrote other words',
		async () => {
			const take = noa.getByTestId('need-take');
			if (await take.isVisible()) await take.click();
			else await noa.getByTestId('need-text').fill('אני צריכה מקום שקט לקרוא בו');
			await avi.getByTestId('need-text').fill('אני צריך תור הוגן לכולם');
			for (const page of [noa, avi]) {
				await page.getByTestId('need-send').click();
				await page.getByTestId('needs-write-state').waitFor({ timeout: WAIT });
			}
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
		"the groups talk and write a proposal; Avi's group tries a joke, and the AI blocks it",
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
			if (noaTable.tableId !== aviTable.tableId) await writeOnScreen(avi, aviTable, JOKE, true);
		},
	],
	[
		'STOP 1: the teacher reads the proposals on the board',
		async () => {
			await writeOnScreen(avi, aviTable, VAGUE);
			await primary();
			await arrive('rate.teacherRead');
			await teacher.getByTestId('check-list').waitFor({ timeout: WAIT });
		},
	],
	[
		"she sent one back; Avi's group wrote again, and she let it in",
		async () => {
			const row = teacher.getByTestId('check-item').filter({ hasText: VAGUE });
			await row.waitFor({ timeout: WAIT });
			await row.getByTestId('check-return').click();
			await avi.getByTestId('check-returned').waitFor({ timeout: WAIT });
			await pause(2_500);
			await writeOnScreen(avi, aviTable, FIXED);
			// After one was sent back, the group's next text waits covered for her.
			const again = teacher.getByTestId('check-item').first();
			await again.getByTestId('check-uncover').click({ timeout: WAIT });
			await again.getByText(FIXED).waitFor({ timeout: WAIT });
			await again.getByTestId('check-approve').click({ timeout: WAIT });
		},
	],
	[
		'first rating: a face, which need is missing, and a comment',
		async () => {
			await primary();
			await arrive('rate.rate');
			await everyone(phones, (p) => p.watchRatings());
			await Promise.all([
				rateHeadless('rate.rate', needIds),
				rateOnScreen(noa, true, 'איפה בדיוק זה יהיה?'),
				rateOnScreen(avi, true, 'כדאי לכתוב מי אחראי'),
			]);
		},
	],
	[
		"improving: each group sees its score, what is missing and the comments; Noa's group rewrote",
		async () => {
			await primary();
			await arrive('rate.improve');
			await noa.getByTestId('comments-panel').waitFor({ timeout: WAIT });
			await noa.getByTestId('score-panel').waitFor({ timeout: WAIT });
			await writeOnScreen(noa, noaTable, BEST_AGAIN);
			// What the window shows while it is watched: the score, then the comments under it.
			await noa.getByTestId('score-panel').evaluate((panel) => panel.scrollIntoView());
		},
	],
	[
		'STOP 2: the clock stands, nobody rates, the teacher reads the new text',
		async () => {
			await primary();
			await arrive('rate.teacherRead');
			await teacher.getByTestId('check-list').waitFor({ timeout: WAIT });
		},
	],
	[
		'second rating: the texts are fixed',
		async () => {
			await primary();
			await arrive('rate.rateAgain');
			const before = await proposalOf(noaTable.tableId);
			await Promise.all([
				rateHeadless('rate.rateAgain', needIds),
				rateOnScreen(avi, false).catch(() => undefined),
			]);
			const after = await proposalOf(noaTable.tableId);
			const changed = Object.keys({ ...before, ...after }).filter(
				(key) => JSON.stringify(before[key]) !== JSON.stringify(after[key]),
			);
			console.info(`changed in the second rating: ${changed.join(', ') || 'nothing'}`);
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
		if (SHOTS) {
			await pause(600);
			for (const [who, page] of Object.entries({ board: teacher, noa, avi }))
				await page.screenshot({ path: `${SHOTS}/${String(n + 1).padStart(2, '0')}-${who}.png` });
		}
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
