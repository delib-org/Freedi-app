// A whole needs game with 30 students, start to results, moved by its own clock: two real phones,
// a teacher's screen and the others as phones without a screen (needs-phone.mjs). It asserts the winner, that
// no phone can read what is not its own, and that the cost is near architecture section 6.
// The mix and the checks are real: functions/.env needs its key. Only made-up sentences.
//
//   node scripts/e2e-needs-30.mjs [--students=21] [--size=2] [--rounds=2] [--shots=<folder>]
//   (what must run first: needs-e2e.mjs). --size: students in a group; when the class does not
//   divide, some groups have one more. --rounds: rounds of investigation questions, where a whole
//   group taps at the same moment.
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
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

const option = (name, fallback) =>
	Number(process.argv.find((arg) => arg.startsWith(`--${name}=`))?.split('=')[1] ?? fallback);
const STUDENTS = option('students', 30);
const HEADLESS = STUDENTS - 2;
const SIZE = option('size', 3);
const ROUNDS = option('rounds', 0);
// Nobody sits alone: the one who is left over joins another group.
const GROUPS = Math.ceil(STUDENTS / SIZE) - (STUDENTS % SIZE === 1 ? 1 : 0);
const BREAK_SECONDS = 5;
/** Rounds are short here, but have room for the breaks of a group with one more. */
const roundOf = (talkSeconds) => BREAK_SECONDS * SIZE + talkSeconds;
const PART_MS = 60_000;
const SIDES = [0, 25, 50, 75, 100];
const SECONDS = {
	'waiting.countdown': 2,
	'opening.watch': 2,
	'side.choose': 7,
	'tables.seat': 4,
	'guiding.ask': 9,
	'guiding.round': roundOf(2),
	'needs.explain': 10,
	'needs.round': roundOf(9),
	'needs.write': 10,
	'needsPick.pick': 9,
	'groupProposal.round': roundOf(2),
	'groupProposal.write': 16,
	'compare.place': 14,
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
const PLANS = [
	'כל יום כיתה אחרת מקבלת את המגרש.',
	'ועדה מכל הכיתות קובעת תור.',
	'פינה עם ספסלים ליד הגדר.',
	'ביום שלישי המגרש של הבנות.',
	'שתי הפסקות כדורגל בשבוע לכל שכבה.',
	'תורנים מחלקים את המגרש.',
	'רשת סביב המגרש.',
	'הקטנים משחקים בהפסקה הראשונה.',
	'משחק חדש בכל שבוע.',
	'מגרש אחד לכדור, אחד לריצה.',
	'רשימת תורות על הדלת.',
	'שולחנות משחק בצל.',
	'כל קבוצה בוחרת יום אחד.',
	'שעון שמראה מתי מתחלפים.',
];
const QUESTIONS = [
	'מה הופך הפסקה לטובה בשבילכם?',
	'מי צריך להחליט איך משתמשים במגרש?',
	'מה קורה למי שלא אוהב כדור?',
];
const OWN_QUESTION = 'למה הגדולים תמיד תופסים את המגרש ראשונים?';

const { mainId, db, check, joinPhone, openTeacher, play, readGame, sees, shot } =
	await openNeedsE2e({
		seconds: SECONDS,
		extra: {
			settings: { tableSize: SIZE, questionRounds: ROUNDS, allowOwnQuestions: true },
			questions: ROUNDS > 0 ? QUESTIONS : [],
		},
	});
const docsOf = async (name) =>
	(await db.collection(name).where('mainId', '==', mainId).get()).docs.map((d) => d.data());
const everyone = (phones, act) => Promise.all(phones.map(act));
const arrive = (phones, at) => everyone(phones, (p) => p.until(() => p.at() === at, at, PART_MS));

/** One round: the group taps together and one tap wins; a group writes its own, one does nothing. */
async function playRound(phones, groups, round, noa) {
	const [writing, silent, ...tapping] = groups;
	const inPart = (n) =>
		everyone(phones, (p) => p.until(() => p.part() === n, `part ${n}`, PART_MS));
	await inPart(round * 2);
	const own = await writing[0].ask(round, OWN_QUESTION);
	const taps = await everyone(tapping, (group) =>
		everyone(group, (p, i) => p.choose(round, `guiding${((round + i) % QUESTIONS.length) + 1}`)),
	);
	check(`round ${round + 1}: a student's own question is taken`, own.ok, own.reason ?? '');
	check(
		`round ${round + 1}: of a group that taps together, one tap wins`,
		taps.every((answers) => answers.filter(({ ok }) => ok).length === 1),
		`${taps.length} groups; ${[...new Set(taps.flat().map(({ reason }) => reason ?? 'ok'))].join()}`,
	);
	if (round === 0) await shot(noa, '30-question');
	await inPart(round * 2 + 1);
	check(
		`round ${round + 1}: the group that did nothing talks too`,
		silent.every((p) => p.question()?.auto === true),
	);
}

/** Follows every group through one round: who had the floor, who prepared, and until when. */
async function watchRound(phones, tables) {
	const spoke = new Map();
	const prepared = new Set();
	// One phone tells for its group, so a group with a real phone in it is followed too.
	const groups = tables
		.map(({ tableId, memberUids }) => ({
			uids: memberUids,
			phone: phones.find((p) => p.seen.tableId === tableId),
		}))
		.filter(({ phone }) => phone);
	while (phones[0].at() === 'needs.round') {
		for (const { phone } of groups) {
			const { speakerUid, preparing } = phone.round();
			if (speakerUid === null) continue;
			if (preparing) prepared.add(speakerUid);
			else spoke.set(speakerUid, [...(spoke.get(speakerUid) ?? []), Date.now()]);
		}
		await new Promise((done) => setTimeout(done, 100));
	}
	const seconds = (uid) => {
		const times = spoke.get(uid) ?? [0];

		return (times.at(-1) - times[0]) / 1000;
	};
	const bySize = Object.entries(Object.groupBy(groups, ({ uids }) => uids.length));
	check(
		'everyone had the floor',
		groups.every(({ uids }) => uids.every((uid) => spoke.has(uid))),
		bySize
			.map(([size, all]) => {
				const times = all[0].uids.map((uid) => seconds(uid).toFixed(1)).join(' + ');

				return `${all.length} of ${size}: ${times} s`;
			})
			.join('; '),
	);
	const sizes = new Set(tables.map(({ memberUids }) => memberUids.length));
	check('groups of every size were followed', bySize.length === sizes.size);
	check(
		'everyone but the first of a group had time to prepare',
		groups.every(({ uids }) => uids.every((uid, i) => prepared.has(uid) === i > 0)),
	);
	const ends = groups.map(({ uids }) => spoke.get(uids.at(-1))?.at(-1) ?? 0);
	const apart = Math.max(...ends) - Math.min(...ends);
	check('all the groups end together', apart < 1000, `${apart} ms apart`);
}

await play(async () => {
	const teacher = await openTeacher();
	const [noa, avi] = await Promise.all(['נועה', 'אבי'].map(joinPhone));
	const phones = await Promise.all(
		Array.from({ length: HEADLESS }, (_, i) => openPhone(mainId, `תלמיד ${i + 1}`)),
	);
	await arrive(phones, 'waiting.wait');
	await everyone(phones, (p) => p.wake());
	const began = Date.now();
	await teacher.getByTestId('needs-primary').click();

	await arrive(phones, 'side.choose');
	await everyone(phones, (p, i) => p.chooseSide(SIDES[i % SIDES.length]));

	if (ROUNDS > 0) {
		await arrive(phones, 'guiding.ask');
		await everyone(phones, (p) => p.until(() => p.seen.table, 'a group', PART_MS));
		const groups = Object.values(Object.groupBy(phones, (p) => p.seen.tableId));
		const whole = groups.filter((group) => group.length === SIZE);
		for (let round = 0; round < ROUNDS; round++) await playRound(phones, whole, round, noa);
	}
	await arrive(phones, 'needs.round');
	await everyone(phones, (p) => p.until(() => p.seen.table, 'a group', PART_MS));
	const tables = await docsOf('classTables');
	const sizes = tables.map(({ memberUids }) => memberUids.length);
	check(
		`${GROUPS} groups, nobody alone, sizes within one`,
		tables.length === GROUPS &&
			Math.min(...sizes) >= Math.min(SIZE, Math.floor(STUDENTS / GROUPS)) &&
			Math.max(...sizes) - Math.min(...sizes) <= 1,
		`${sizes.sort().join()}`,
	);
	const breaks = (async () => {
		const card = noa.locator('.needs-speaker--ready');
		await card.waitFor({ timeout: PART_MS });
		await Promise.all([shot(noa, '30-ready'), shot(teacher, '30-stage-ready')]);

		return card.textContent();
	})();
	const [, words] = await Promise.all([watchRound(phones, tables), breaks]);
	check('a real phone shows the break', words.includes('מיד התור'), words);

	await arrive(phones, 'needs.write');
	const from = Date.now();
	const [answers] = await Promise.all([
		everyone(phones, (p, i) => p.sendNeed(NEEDS[i % NEEDS.length])),
		noa.getByTestId('need-text').fill('מקום שקט לקרוא בו'),
		avi.getByTestId('need-text').fill('תור הוגן לכולם'),
	]);
	check(
		`${HEADLESS} students send a need together`,
		answers.every(({ ok }) => ok),
		`${Date.now() - from} ms ${[...new Set(answers.map(({ reason }) => reason ?? 'ok'))].join()}`,
	);

	await teacher.getByTestId('needs-review').waitFor({ timeout: PART_MS });
	check('the unsent drafts are taken too', (await docsOf('classRawNeeds')).length === STUDENTS);
	await teacher.getByTestId('needs-primary').click();
	await arrive(phones, 'needsPick.pick');
	const [a, b, c] = (await readGame()).needs.map(({ needId }) => needId);
	await everyone(phones, (p) => p.pick([a, b, c]));

	await arrive(phones, 'groupProposal.round');
	await everyone(phones, (p) => p.watchProposal());
	await arrive(phones, 'groupProposal.write');
	const writers = tables
		.map(({ tableId }) => phones.find((p) => p.seen.tableId === tableId))
		.filter(Boolean);
	// The two real phones may be a pair: nobody writes for them here.
	const written = writers.length;
	check('every group has a writer', written >= GROUPS - (SIZE === 2 ? 1 : 0), `${written}`);
	await everyone(writers, async (p, i) => {
		const pen = await p.takePen();
		if (!pen.ok) throw new Error(`pen: ${pen.reason}`);
		const text = i === 0 ? BEST : PLANS[i - 1];
		const third = Math.ceil(text.length / 3);
		for (const n of [1, 2, 3]) await p.saveDraft(text.slice(0, third * n));
		// The last two never press "send": their draft goes by itself.
		if (i < written - 2) await p.send(text);
	});

	await arrive(phones, 'compare.place');
	await everyone(phones, (p) => p.watchSet());
	await everyone(phones, (p) => p.until(() => p.seen.set, 'a set', PART_MS));
	check('all the proposals are in', Object.keys((await readGame()).sent).length === written);
	const winner = writers[0].seen.tableId;
	const isBest = ({ body }) => body.text === BEST;
	check(
		'nobody was dealt the proposal of their own group',
		phones.filter((p) => p.seen.tableId === winner).every((p) => !p.seen.set.dealt.some(isBest)),
	);
	const dealt = JSON.stringify(phones.map((p) => p.seen.set.dealt));
	check(
		'a set says nothing of who wrote it',
		!tables.some(({ tableId, memberUids }) =>
			[tableId, ...memberUids].some((id) => dealt.includes(id)),
		),
	);
	const [spy, other] = [phones[0], phones.find((p) => p.seen.tableId !== phones[0].seen.tableId)];
	const closed = [
		`classGroupProposals/${other.seen.tableId}`,
		`classComparisons/${mainId}--${other.uid}`,
		`classNeedChoices/${mainId}--${other.uid}`,
		`classRawNeeds/${mainId}--${other.uid}`,
		`classSides/${other.uid}--${mainId}`,
		`classNeedsGames/${mainId}/server/finals`,
	];
	const open = [];
	for (const path of closed) if (await spy.canRead(path)) open.push(path.split('/')[0]);
	check('no phone reads what is not its own', open.length === 0, open.join());
	await everyone(phones, (p) =>
		p.place(({ dealt: offers }) => (offers.find(isBest) ?? offers[0]).key),
	);

	await arrive(phones, 'results.talk');
	await teacher.getByTestId('stage-winner').waitFor({ timeout: PART_MS });
	const { results, seq } = await readGame();
	check('the proposal everyone placed wins', results.winnerIds.join() === winner);
	await sees(teacher.getByTestId('stage-winner'), 'מאחורי רשת', 'the stage shows it');
	await noa.getByTestId('result-place').waitFor();
	await teacher.waitForTimeout(500);
	await Promise.all([shot(teacher, '30-results'), shot(noa, '30-phone')]);
	check('the stage does not scroll sideways', await noOverflow(teacher));

	const refused = phones.flatMap(({ errors }) => errors);
	check('no listener was refused', refused.length === 0, refused.slice(0, 3).join());
	const cost = phones.reduce(
		(sum, p) => ({
			reads: sum.reads + p.cost.reads,
			writes: sum.writes + p.cost.writes,
			calls: sum.calls + p.cost.calls,
		}),
		{ reads: 0, writes: 0, calls: 0 },
	);
	const each = (total) => Math.round(total / HEADLESS);
	console.info(
		`a phone: ${each(cost.reads)} reads, ${each(cost.writes)} writes, ${each(cost.calls)} calls; ` +
			`the game doc changed ${seq} times; ${Math.round((Date.now() - began) / 1000)} s`,
	);
	// Section 6.2: about 5,000 reads and 900 calls for a class; this game has fewer drafts.
	check('a class stays under the reads that were planned', each(cost.reads) * STUDENTS < 5_000);
	check('and under the calls', cost.calls < 900);
	await everyone(phones, (p) => p.close());
});
