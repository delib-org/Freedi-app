// The rating step of a needs game with a whole class: two real phones, the teacher's screen in
// light and in dark, and the others as phones without a screen (needs-phone.mjs). The class
// rates a first set with the faces, marks which need is missing, some groups rewrite, the class
// rates again, and the results show. It asserts what the class agreed on, that the stage shows no
// text before the results, and that no phone reads another's faces.
// The mix and the checks are real: functions/.env needs its key. Only made-up sentences.
//
//   node scripts/e2e-needs-rating.mjs [--students=30] [--size=3] [--mood=agree|split|cold]
//                                     [--shots=<folder>]
//   (what must run first: needs-e2e.mjs). --mood: `agree` ends with one winning proposal,
//   `split` with two leading ones, `cold` with no agreement.
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { BASE_URL } from './e2e-env.mjs';
import { noOverflow, openNeedsE2e } from './needs-e2e.mjs';

// The phone runs the app's own TypeScript, so it is bundled before it is loaded.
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

const argOf = (name, fallback) =>
	process.argv.find((arg) => arg.startsWith(`--${name}=`))?.split('=')[1] ?? fallback;
const STUDENTS = Number(argOf('students', 30));
const HEADLESS = STUDENTS - 2;
const SIZE = Number(argOf('size', 3));
const MOOD = argOf('mood', 'agree');
const GROUPS = Math.ceil(STUDENTS / SIZE) - (STUDENTS % SIZE === 1 ? 1 : 0);
const BREAK_SECONDS = 5;
const roundOf = (talkSeconds) => BREAK_SECONDS * SIZE + talkSeconds;
const PART_MS = 90_000;
const SIDES = [0, 25, 50, 75, 100];
// The teacher moves the rating on herself here, so its parts are long enough not to end alone.
const SECONDS = {
	'waiting.countdown': 2,
	'opening.watch': 2,
	'side.choose': 7,
	'tables.seat': 4,
	'needs.explain': 10,
	'needs.round': roundOf(2),
	'needs.write': 10,
	'needsPick.pick': 9,
	'groupProposal.round': roundOf(2),
	'groupProposal.write': 20,
	'rate.rate': 240,
	'rate.improve': 240,
	'rate.rateAgain': 240,
	'results.talk': 300,
};
const NEEDS = [
	'מקום שקט לשבת בו',
	'זמן קבוע לכדורגל',
	'תור הוגן למגרש',
	'להרגיש בטוחים מכדורים',
	'שגם הבנות יקבלו את המגרש',
	'משחקים אחרים חוץ מכדורגל',
	'שכל הכיתות יחליטו יחד',
	'שמישהו ישמור על הכללים',
	'לא לריב בכל הפסקה',
	'שגם הקטנים ישחקו',
];
const BEST = 'חצי מגרש לכדורגל לפי תור קבוע, חצי למשחקים אחרים, ופינה שקטה מאחורי רשת.';
const BEST_AGAIN = `${BEST} תורן מכל כיתה שומר על הכללים.`;
const SECOND = 'כל יום כיתה אחרת מקבלת את המגרש, ובכל יום יש גם פינה למשחקים שקטים.';
const NOT_A_PROPOSAL = 'חחחחח בננה בננה לול אין לי מושג';
const PLANS = [
	'ועדה מכל הכיתות קובעת תור למגרש.',
	'פינה עם ספסלים ליד הגדר למי שרוצה שקט.',
	'ביום שלישי המגרש של הבנות.',
	'שתי הפסקות כדורגל בשבוע לכל שכבה.',
	'תורנים מחלקים את המגרש בכל הפסקה.',
	'רשת סביב המגרש כדי שכדורים לא יפגעו.',
	'הקטנים משחקים בהפסקה הראשונה.',
	'משחק חדש בכל שבוע במגרש.',
	'מגרש אחד לכדור ומגרש אחד לריצה.',
	'רשימת תורות על דלת הכיתה.',
	'שולחנות משחק בצל ליד המגרש.',
	'כל קבוצה בוחרת יום אחד בשבוע.',
];
const LOVED = { agree: [BEST, BEST_AGAIN], split: [BEST, BEST_AGAIN, SECOND], cold: [] }[MOOD];
const COOL_FACES = MOOD === 'cold' ? [-1, -0.5, 0] : [-0.5, 0, 0.5];
const OUTCOME = { agree: 'winner', split: 'leading', cold: 'none' }[MOOD];

const { mainId, db, check, joinPhone, openTeacher, play, readGame, sees, shot } =
	await openNeedsE2e({ seconds: SECONDS, extra: { settings: { tableSize: SIZE } } });
const docsOf = async (name) =>
	(await db.collection(name).where('mainId', '==', mainId).get()).docs.map((d) => d.data());
const everyone = (phones, act) => Promise.all(phones.map(act));
const arrive = (phones, at) => everyone(phones, (p) => p.until(() => p.at() === at, at, PART_MS));
const textOf = ({ body }) => body.text;
const settled = (page) => page.waitForTimeout(600);

/** What a student without a screen thinks of a proposal. One of them likes everything. */
function faceOf(index, card) {
	if (index === 5) return 1;
	const text = textOf(card);
	if (LOVED.includes(text)) return index % 4 === 0 ? 0.5 : 1;
	if (text === NOT_A_PROPOSAL) return -1;

	return COOL_FACES[(index + text.length) % COOL_FACES.length];
}

/** Rates what is in hand, asks for more, and again, until all is rated or the part is over. */
async function rateAll(p, index, at, needIds) {
	const open = () => p.at() === at;
	const refused = [];
	const marks = async (card) => {
		if (at !== 'rate.rate' || (index + card.key.length) % 4 === 0) return;
		// Most of the class misses the same need in the best proposal.
		const best = LOVED.includes(textOf(card)) && index % 3 > 0;
		const needId = best ? needIds[7] : needIds[(index + textOf(card).length) % needIds.length];
		const answer = await p.markMissing(card.key, index % 7 === 0 ? 'none' : needId);
		if (!answer.ok) refused.push(`mark: ${answer.reason}`);
	};
	while (open()) {
		refused.push(...(await p.rateHand((card) => faceOf(index, card), open, marks)));
		if (!open() || !(p.seen.ratings?.left > 0)) break;
		const held = p.seen.ratings.cards.length;
		const more = await p.rateSet();
		if (!more.ok) {
			refused.push(`set: ${more.reason}`);
			break;
		}
		await p.until(() => p.seen.ratings.cards.length > held || !open(), 'more proposals', PART_MS);
	}

	return refused;
}

/** A real phone rates its first set with the faces, and marks one missing need. */
async function rateOnScreen(page, name) {
	const cards = page.getByTestId('rate-list').getByTestId('rate-card');
	await cards.first().waitFor({ timeout: PART_MS });
	await shot(page, `phone-rate-reading-${name}`);
	const count = await cards.count();
	const faces = [5, 4, 2, 3, 5];
	for (let i = 0; i < count; i++) {
		const face = cards.nth(i).getByTestId(`rate-face-${faces[i % faces.length]}`);
		await face.scrollIntoViewIfNeeded();
		await page.waitForFunction((button) => !button.disabled, await face.elementHandle(), {
			timeout: PART_MS,
		});
		if (i === 1) await shot(page, `phone-rate-unrated-${name}`);
		await face.click();
		if (i === 0) {
			await cards.first().getByTestId('missing-ask').click();
			await cards.first().getByTestId('missing-choice').last().scrollIntoViewIfNeeded();
			await page.mouse.wheel(0, 140);
			await settled(page);
			await shot(page, `phone-rate-missing-picker-${name}`);
			await cards.first().getByTestId('missing-choice').nth(1).click();
		}
	}
	await page.getByTestId('rate-state').scrollIntoViewIfNeeded();
	await settled(page);
	await shot(page, `phone-rate-rated-${name}`);

	return count;
}

await play(async () => {
	const teacher = await openTeacher();
	const dark = await openTeacher({ width: 1280, height: 800 }, 'dark');
	const stage = async (name) => {
		await Promise.all([settled(teacher), settled(dark)]);
		await Promise.all([shot(teacher, `stage-${name}-light`), shot(dark, `stage-${name}-dark`)]);
	};
	const [noa, avi] = await Promise.all(['נועה', 'אבי'].map(joinPhone));
	const phones = await Promise.all(
		Array.from({ length: HEADLESS }, (_, i) => openPhone(mainId, `תלמיד ${i + 1}`)),
	);
	await arrive(phones, 'waiting.wait');
	await everyone(phones, (p) => p.wake());
	await teacher.getByTestId('needs-primary').click();

	await arrive(phones, 'side.choose');
	await everyone(phones, (p, i) => p.chooseSide(SIDES[i % SIDES.length]));
	await arrive(phones, 'needs.write');
	await everyone(phones, (p) => p.until(() => p.seen.table, 'a group', PART_MS));
	const tables = await docsOf('classTables');
	check(`${GROUPS} groups`, tables.length === GROUPS, `${tables.length}`);
	await Promise.all([
		everyone(phones, (p, i) => p.sendNeed(NEEDS[i % NEEDS.length])),
		noa.getByTestId('need-text').fill('מקום שקט לקרוא בו'),
		avi.getByTestId('need-text').fill('תור הוגן לכולם'),
	]);
	await teacher.getByTestId('needs-review').waitFor({ timeout: PART_MS });
	await teacher.getByTestId('needs-primary').click();
	await arrive(phones, 'needsPick.pick');
	const needIds = (await readGame()).needs.map(({ needId }) => needId);
	await everyone(phones, (p, i) =>
		p.pick([0, 1, 2].map((n) => needIds[(i + n * 3) % needIds.length])),
	);
	for (const page of [noa, avi]) {
		const needs = page.getByTestId('need-row');
		for (const n of [2, 0, 4])
			await needs
				.nth(n)
				.click({ timeout: 3_000 })
				.catch(() => undefined);
	}

	await arrive(phones, 'groupProposal.round');
	await everyone(phones, (p) => p.watchProposal());
	await arrive(phones, 'groupProposal.write');
	const subs = await db.collection('statementsSubscribe').where('statementId', '==', mainId).get();
	const names = Object.fromEntries(
		subs.docs.map((d) => d.data()).map(({ userId, user }) => [user?.displayName, userId]),
	);
	const tableOf = (name) => tables.find(({ memberUids }) => memberUids.includes(names[name]));
	const writerOf = ({ tableId }) => phones.find((p) => p.seen.tableId === tableId);
	const [noaTable, aviTable] = [tableOf('נועה'), tableOf('אבי')];
	const sameGroup = noaTable.tableId === aviTable.tableId;
	// The real phones see the two ends: the proposal the class loves, and one that is not one.
	const others = tables.filter((table) => table !== noaTable && table !== aviTable);
	const texts = new Map([[noaTable.tableId, BEST]]);
	if (!sameGroup) texts.set(aviTable.tableId, NOT_A_PROPOSAL);
	others.forEach(({ tableId }, i) => texts.set(tableId, i === 0 ? SECOND : PLANS[i - 1]));
	const writers = tables.map(writerOf).filter(Boolean);
	check('every group has a writer', writers.length === GROUPS, `${writers.length}`);
	await everyone(writers, async (p, i) => {
		const pen = await p.takePen();
		if (!pen.ok) throw new Error(`pen: ${pen.reason}`);
		const text = texts.get(p.seen.tableId);
		await p.saveDraft(text);
		// The last one never presses "send": its text goes by itself when the time is up.
		if (i < writers.length - 1) await p.send(text);
	});
	await teacher.getByTestId('stage-sent').waitFor({ timeout: PART_MS });
	await stage('7-proposals');

	// Nothing reaches the class before her press.
	await arrive(phones, 'rate.teacherRead');
	const nothing = phones.every((p) => !p.seen.ratings?.cards.length);
	check('nothing was dealt before the teacher let it', nothing);
	const own = await teacher.context().newPage();
	await own.setViewportSize({ width: 390, height: 844 });
	await own.goto(`${BASE_URL}/t/${mainId}?view=texts`, { waitUntil: 'domcontentloaded' });
	await own.getByTestId('check-list').waitFor({ timeout: PART_MS });
	await settled(own);
	await shot(own, '8-private-page-phone');
	await own.close();
	await settled(noa);
	await shot(noa, 'phone-8-waits-for-teacher-noa');
	await stage('8-teacher-reads');
	const reading = await teacher.locator('.needs-game').innerText();
	check(
		'the stage shows no text while she reads',
		![...texts.values()].some((text) => reading.includes(text.slice(0, 12))),
	);
	await teacher.getByTestId('needs-primary').click();

	// The first rating.
	await arrive(phones, 'rate.rate');
	await everyone(phones, (p) => p.watchRatings());
	await everyone(phones, (p) =>
		p.until(() => p.seen.ratings?.cards.length, 'a first set', PART_MS),
	);
	const game = await readGame();
	const entries = (await docsOf('classGroupProposals')).map(({ tableId, entry }) => [
		tableId,
		entry,
	]);
	const entryOf = Object.fromEntries(entries);
	console.info(
		`entry check: ${entries.map(([, entry]) => `${entry?.state}/${entry?.by}`).join(' ')}; work ${JSON.stringify(game.work ?? null)}`,
	);
	if (!sameGroup) {
		const joke = entryOf[aviTable.tableId];
		check('a joke is marked for the teacher', joke?.state === 'look', joke?.by);
	}
	check(
		'real proposals pass the entry check',
		others.every(({ tableId }) => entryOf[tableId]?.state === 'ok'),
	);
	const hands = phones.map((p) => p.seen.ratings.cards);
	check(
		'nobody was dealt the proposal of their own group',
		phones.every((p, i) => !hands[i].some((card) => textOf(card) === texts.get(p.seen.tableId))),
	);
	check(
		'what she did not let in is not dealt',
		!hands.flat().some((card) => textOf(card) === NOT_A_PROPOSAL),
	);
	const dealt = JSON.stringify(hands);
	check(
		'a hand says nothing of who wrote it',
		!tables.some(({ tableId, memberUids }) =>
			[tableId, ...memberUids].some((id) => dealt.includes(id)),
		),
	);
	const tooSoon = await phones[0].rateHand(
		() => 0,
		() => false,
	);
	const answer = await phones[1].markMissing(phones[1].seen.ratings.cards[0].key, 'none');
	check('a need is not marked before a face', !answer.ok, answer.reason ?? 'taken');
	check('nothing was rated yet', tooSoon.length === 0);

	const onScreen = rateOnScreen(noa, 'noa');
	const first = everyone(phones, (p, i) => rateAll(p, i, 'rate.rate', needIds));
	await teacher.getByTestId('stage-rated').waitFor({ timeout: PART_MS });
	await teacher.waitForTimeout(9_000);
	await stage('8-rating');
	const shown = await teacher.locator('.needs-game').innerText();
	check(
		'the stage shows no text of a proposal while the class rates',
		![...texts.values()].some((text) => shown.includes(text.slice(0, 12))),
	);
	check('the stage shows no faces', (await teacher.getByTestId('face-split').count()) === 0);
	check('a real phone got a set', (await onScreen) >= 3, `${await onScreen}`);
	const refusedFirst = (await first).flat();
	check(
		'the faces and the marks were taken',
		refusedFirst.every((reason) => reason === 'too-soon'),
		[...new Set(refusedFirst)].join() || `${phones.length} students`,
	);
	if (await noa.getByTestId('rate-more').isVisible()) {
		await noa.getByTestId('rate-more').scrollIntoViewIfNeeded();
		await shot(noa, 'phone-rate-more-noa');
		await noa.getByTestId('rate-more').click();
		await noa.getByTestId('rate-folded').waitFor({ timeout: PART_MS });
		await settled(noa);
		await shot(noa, 'phone-rate-folded-noa');
	}
	await shot(avi, 'phone-rate-avi');
	await sees(teacher.getByTestId('stage-not-rated'), 'אבי', 'the stage names who did not rate');
	await sees(teacher.getByTestId('stage-same-face'), 'אחד', 'and counts who gave one face to all');
	const tight = await noa.evaluate(() =>
		[...document.querySelectorAll('.text-card__body, .needs-missing__ask')].every(
			(el) => el.scrollWidth <= el.clientWidth + 1,
		),
	);
	check('no text of a card is cut on the phone', tight && (await noOverflow(noa)));
	await stage('8-rating-end');
	const [spy, other] = [phones[0], phones.find((p) => p.seen.tableId !== phones[0].seen.tableId)];
	const closed = [
		`classGroupProposals/${other.seen.tableId}`,
		`classProposalRatings/${mainId}--${other.uid}`,
		`classNeedChoices/${mainId}--${other.uid}`,
		`classNeedsGames/${mainId}/server/finals`,
	];
	const open = [];
	for (const path of closed) if (await spy.canRead(path)) open.push(path.split('/')[0]);
	check('no phone reads what is not its own', open.length === 0, open.join());

	// Improving.
	await sees(
		teacher.getByTestId('needs-primary'),
		'מעבר לשיפור',
		'the teacher goes on to improving',
	);
	await teacher.getByTestId('needs-primary').click();
	await arrive(phones, 'rate.improve');
	const rated = writers.filter((p) => sameGroup || p.seen.tableId !== aviTable.tableId);
	await everyone(rated, (p) =>
		p.until(() => p.seen.proposal?.marks?.builtAt >= p.seen.game.enteredAt, 'the marks', PART_MS),
	);
	const marked = writerOf(noaTable).seen.proposal.marks.counts;
	check(
		'a group gets what the class marked in its text',
		MOOD === 'cold' ? Object.keys(marked).length > 0 : marked[needIds[7]] >= 5,
		JSON.stringify(marked),
	);
	await noa.getByTestId('marks-panel').waitFor({ timeout: PART_MS });
	await settled(noa);
	await shot(noa, 'phone-improve-marks-noa');
	if (!sameGroup) {
		await avi.getByTestId('rate-ours-out').waitFor({ timeout: PART_MS });
		await settled(avi);
		await shot(avi, 'phone-improve-not-let-in-avi');
	}
	const rewriting = [noaTable, others[1], others[2]].map(writerOf);
	const again = await everyone(rewriting, async (p, i) => {
		const pen = await p.takePen();
		const text = i === 0 ? BEST_AGAIN : `${texts.get(p.seen.tableId)} וגם לוח תורות ליד המגרש.`;
		await p.saveDraft(text);

		return pen.ok ? p.send(text) : pen;
	});
	check(
		'three groups send a better text',
		again.every(({ ok }) => ok),
		again.map(({ reason }) => reason ?? 'ok').join(),
	);
	// One group writes on and does not send: the teacher sees that changes wait.
	const waiting = writerOf(others[3]);
	await waiting.takePen();
	await waiting.saveDraft(`${texts.get(waiting.seen.tableId)} ואולי גם טורניר.`);
	await sees(teacher.getByTestId('stage-improved'), '3', 'the stage counts the new texts');
	await settled(noa);
	await shot(noa, 'phone-improve-sent-noa');
	await stage('8i-improving');
	const improving = await teacher.locator('.needs-game').innerText();
	check(
		'the stage shows no need a group was marked for',
		!game.needs.some(({ text }) => improving.includes(text)),
	);
	const buttons = teacher.getByTestId('stage-group');
	const sheetOf = async (table, name) => {
		await buttons.nth(table.n - 1).click();
		await teacher.getByTestId('sheet-state').waitFor();
		await dark
			.getByTestId('stage-group')
			.nth(table.n - 1)
			.click();
		await dark.getByTestId('sheet-state').waitFor();
		await stage(name);
		await teacher.getByTestId('needs-sheet-close').click();
		await dark.getByTestId('needs-sheet-close').click();
	};
	await sheetOf(noaTable, '8i-group-sheet');
	if (!sameGroup) await sheetOf(aviTable, '8i-group-sheet-joke');
	check('the stage does not scroll sideways', await noOverflow(teacher));

	// The new texts wait for her: the class would go on with the old ones.
	const letIn = async () =>
		(await docsOf('classGroupProposals')).filter(
			({ sent, approved }) => sent && approved?.hash === sent.hash,
		).length;
	const before = await letIn();
	await teacher.getByTestId('approve-new').click();
	await teacher.getByTestId('approve-new').waitFor({ state: 'detached', timeout: PART_MS });
	check(
		'her press lets the three new texts in',
		(await letIn()) - before === 3,
		`${before} before`,
	);

	// The stop: the class waits, the teacher reads, and only then the second rating opens.
	await sees(teacher.getByTestId('needs-primary'), 'סיום השיפור', 'the teacher ends the improving');
	await teacher.getByTestId('needs-primary').click();
	await arrive(phones, 'rate.teacherRead');
	await noa.getByTestId('rate-wait').waitFor({ timeout: PART_MS });
	await shot(noa, 'phone-improve-stop-noa');
	await stage('8i-stop');
	await teacher.getByTestId('needs-primary').click();
	await arrive(phones, 'rate.rateAgain');
	const textsOf = async () =>
		JSON.stringify(
			(await docsOf('classGroupProposals')).map(({ sent, approved }) => [sent, approved]),
		);
	const fixed = await textsOf();
	check(
		'nothing to approve while the class rates again',
		(await teacher.getByTestId('approve-new').count()) === 0,
	);
	// The server hands out the second sets when the part opens; a phone that missed it asks.
	await everyone(phones, async (p) => {
		const dealt = () => p.seen.ratings.cards.some(({ round }) => round === 2);
		await p.until(dealt, 'a second set', 15_000).catch(() => p.rateSet());
	});
	const second = everyone(phones, (p, i) => rateAll(p, i, 'rate.rateAgain', needIds));
	await noa.locator('.needs-rate-card__changed').first().waitFor({ timeout: PART_MS });
	await settled(noa);
	await shot(noa, 'phone-rate-again-noa');
	await avi.getByTestId('rate-list').waitFor({ timeout: PART_MS });
	await shot(avi, 'phone-rate-again-avi');
	const refusedAgain = (await second).flat();
	check('no text changed during the second rating', (await textsOf()) === fixed);
	check(
		'the second faces were taken',
		refusedAgain.every((reason) => reason === 'too-soon'),
		[...new Set(refusedAgain)].join() || 'all',
	);
	check(
		'the improved proposals came back to be rated',
		phones.some((p) => p.seen.ratings.cards.some((card) => card.improved)),
	);
	await stage('8-rating-again');

	/** The teacher opens the podium place by place; no phone knows a place before the board does. */
	const openPodium = async (results) => {
		const places = Math.min(3, results.consensus.proposals.filter(({ ranked }) => ranked).length);
		if (OUTCOME === 'none') return;
		await noa.getByTestId('result-opening').waitFor({ timeout: PART_MS });
		check(
			'the podium is closed at first',
			!(await teacher.getByTestId('stage-outcome').innerText()).includes(BEST.slice(0, 12)) &&
				!(await noa.getByTestId('stage-top').isVisible()),
		);
		await stage('9-podium-closed');
		const steps = await teacher.getByTestId('podium-step').count();
		for (let n = 1; n <= steps; n++) {
			await teacher.getByTestId('needs-primary').click();
			await teacher.locator('[data-state="rolling"]').waitFor({ timeout: PART_MS });
			await shot(teacher, `stage-9-podium-${n}-drums`);
			check(
				'no press while the drums roll',
				(await teacher.getByTestId('needs-primary').getAttribute('aria-disabled')) === 'true',
			);
			await teacher
				.locator('[data-state="rolling"]')
				.waitFor({ state: 'detached', timeout: PART_MS });
			await teacher.waitForTimeout(1_000);
			await stage(`9-podium-${n}`);
			if (n < steps) {
				await shot(noa, `phone-podium-${n}-noa`);
				await shot(avi, `phone-podium-${n}-avi`);
				check('the winner is still a secret', await noa.getByTestId('result-opening').isVisible());
			}
		}
		const [last, bar] = await Promise.all([
			teacher.getByTestId('podium').boundingBox(),
			teacher.getByTestId('needs-bar').boundingBox(),
		]);
		check('the whole podium is above the bar', last.y + last.height <= bar.y);
		check('the podium has its places', steps <= places && steps > 0, `${steps}`);
	};

	// The results.
	await teacher.getByTestId('needs-primary').click();
	const go = teacher.getByTestId('needs-peek-go');
	if (await go.isVisible().catch(() => false)) await go.click();
	await arrive(phones, 'results.talk');
	await teacher.getByTestId('stage-outcome').waitFor({ timeout: PART_MS });
	const { results } = await readGame();
	await openPodium(results);
	const scores = results.consensus.proposals
		.map(
			({ tableId, score, n }) => `${texts.get(tableId)?.slice(0, 10)}: ${score?.toFixed(2)} (${n})`,
		)
		.join('; ');
	check('the results are of the faces', results.basis === 'consensus', scores);
	check(
		`the class ends with "${OUTCOME}"`,
		results.consensus.outcome === OUTCOME,
		results.consensus.outcome,
	);
	if (MOOD === 'agree') {
		check('the proposal the class loves wins', results.winnerIds.join() === noaTable.tableId);
		await sees(teacher.getByTestId('stage-top'), 'תורן מכל כיתה', 'the stage shows its new text');
	}
	if (MOOD === 'split') {
		check('two proposals lead', results.consensus.leadingIds.length === 2);
	}
	await stage('9-results');
	await teacher
		.getByTestId('stage-others')
		.scrollIntoViewIfNeeded()
		.catch(() => undefined);
	await dark
		.getByTestId('stage-others')
		.scrollIntoViewIfNeeded()
		.catch(() => undefined);
	await stage('9-results-others');
	await noa.getByTestId('result-class').waitFor({ timeout: PART_MS });
	await settled(noa);
	await shot(noa, `phone-results-${OUTCOME}-noa`);
	await noa
		.getByTestId('result-ours')
		.scrollIntoViewIfNeeded()
		.catch(() => undefined);
	await shot(noa, `phone-results-${OUTCOME}-ours-noa`);
	await avi.getByTestId('result-class').waitFor({ timeout: PART_MS });
	await avi
		.getByTestId('result-ours')
		.scrollIntoViewIfNeeded()
		.catch(() => undefined);
	await shot(avi, `phone-results-${OUTCOME}-ours-avi`);
	for (const page of [teacher, dark]) {
		await page.goto(`${BASE_URL}/t/${mainId}?view=texts`, { waitUntil: 'domcontentloaded' });
		await page.getByTestId('check-list').waitFor();
	}
	await stage('9-what-they-wrote');
	check('the stage does not scroll sideways at the results', await noOverflow(teacher));
	for (const page of [noa, avi]) check('a phone does not scroll sideways', await noOverflow(page));

	const refused = phones.flatMap(({ errors }) => errors);
	check('no listener was refused', refused.length === 0, refused.slice(0, 3).join());
	const calls = phones.reduce((sum, p) => sum + p.cost.calls, 0);
	console.info(`a phone: ${Math.round(calls / HEADLESS)} calls`);
	await everyone(phones, (p) => p.close());
});
