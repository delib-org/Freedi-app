// E2E of the investigation questions of a needs game (docs/ia/join-class-discussion-questions.md):
// one student chooses for the group, the first choice wins, a student writes one, nobody chooses,
// the rounds go on, and the teacher hides a student's question without showing it to the class.
//
//   node scripts/e2e-needs-questions.mjs [--place=beforeProposal] [--shots=<folder>]
//   (what must run first: needs-e2e.mjs)
import { noOverflow, openNeedsE2e } from './needs-e2e.mjs';

const PLACE =
	process.argv.find((arg) => arg.startsWith('--place='))?.split('=')[1] ?? 'beforeNeeds';
const isLate = PLACE === 'beforeProposal';
const QUESTIONS = [
	'מה הופך הפסקה לטובה בשבילכם?',
	'מי צריך להחליט איך משתמשים במגרש, ולמה דווקא הם?',
	'מה קורה למי שלא אוהב לשחק בכדור?',
];
const OWN = 'למה הגדולים תמיד תופסים את המגרש ראשונים?';
const CHOOSE_S = 60;
/** The guard against a finger that was on its way to the screen before, and a little more. */
const SETTLE_MS = 900;
const SECONDS = {
	'waiting.countdown': 2,
	'opening.watch': 2,
	'side.choose': 4,
	'tables.seat': 90,
	'guiding.ask': CHOOSE_S,
	'guiding.round': 60,
	'needs.round': 60,
	'groupProposal.round': 60,
};

const { mainId, db, check, joinPhone, openTeacher, play, readGame, sees, shot } =
	await openNeedsE2e({
		seconds: SECONDS,
		extra: {
			settings: { questionRounds: 3, questionsPlace: PLACE, allowOwnQuestions: true },
			questions: QUESTIONS,
		},
	});

const name = (part) => `${isLate ? 'late' : 'play'}-${part}`;
const stepOf = (page) => page.locator('.needs-frame .frame__stage');
const questionOf = (page) => page.getByTestId('group-question');
const choices = (page) => page.getByTestId('question-choice');
const readTables = async () =>
	(await db.collection('classTables').where('mainId', '==', mainId).get()).docs.map((d) =>
		d.data(),
	);

/** The question and whose turn it is are on the screen together, with nothing to scroll. */
const fitsPhone = (page) =>
	page.evaluate(() => {
		const line = document.querySelector('.needs-speaker__line')?.getBoundingClientRect();

		return Boolean(line) && line.bottom <= window.innerHeight;
	});

await play(async () => {
	const teacher = await openTeacher();
	const primary = teacher.getByTestId('needs-primary');
	const status = teacher.getByTestId('needs-status');
	const cards = teacher.getByTestId('needs-group-card');
	const phones = await Promise.all(['נועה', 'אבי', 'דנה'].map(joinPhone));
	const [noa, avi, dana] = phones;
	await primary.click();
	await sees(stepOf(noa), 'חלוקה לקבוצות', 'the class is divided into groups', 40_000);
	await noa.getByTestId('needs-group').waitFor();
	check('the three phones sit in one group', (await readTables()).length === 1);

	const steps = (await readGame()).plan.steps.map(({ key }) => key);
	const at = steps.indexOf('guiding');
	check(
		'the step is where the teacher put it, one circle of ten',
		steps[at + 1] === (isLate ? 'groupProposal' : 'needs') &&
			(await teacher.locator('[data-testid^="needs-step-"]').count()) === 10,
		steps.join(),
	);
	const openStep = async () => {
		await teacher.getByTestId(`needs-step-${at}`).click();
		await teacher.waitForTimeout(400);
		await shot(teacher, name('1-teacher-peek'));
		await teacher.getByTestId('needs-peek-go').click();
	};
	if (isLate) {
		await openStep();
		await sees(teacher.getByText('עוד אין צרכי כיתה'), /./, 'the class makes its needs first');
		await teacher.keyboard.press('Escape');
		await db.doc(`classNeedsGames/${mainId}`).update({
			needs: [1, 2, 3].map((n) => ({ needId: `n${n}`, text: `צורך לדוגמה ${n}`, sourceCount: 1 })),
			needsState: 'proposed',
			needsVersion: 1,
		});
		await openStep();
	} else await primary.click();

	// ---- round 1: two students tap at the same moment
	await Promise.all(phones.map((page) => choices(page).nth(2).waitFor()));
	await sees(stepOf(noa), 'שאלות חקירה', 'the phones come to the questions');
	check(
		'the needs are frozen only after the pick',
		(await readGame()).needsState === (isLate ? 'frozen' : 'none'),
		(await readGame()).needsState,
	);
	await sees(status, '0 מתוך 1 קבוצות בחרו', 'the bar counts the groups that chose');
	await Promise.all([shot(noa, name('2-choose')), shot(teacher, name('2-teacher-choose'))]);
	await noa.waitForTimeout(SETTLE_MS);
	await Promise.all([choices(noa).nth(0).tap(), choices(avi).nth(1).tap()]);
	await Promise.all(phones.map((page) => questionOf(page).waitFor()));
	const [first, second, third] = await Promise.all(
		phones.map((page) => questionOf(page).locator('h1').textContent()),
	);
	check('one question for the whole group', first === second && second === third, first);
	const takenOn = await Promise.all(
		phones.map((page) => page.getByTestId('question-taken').count()),
	);
	check(
		'only the one who tapped second reads that another chose',
		takenOn[2] === 0 && takenOn[0] + takenOn[1] === 1,
		takenOn.join(),
	);
	await Promise.all([
		shot(noa, name('3-chosen-noa')),
		shot(avi, name('3-chosen-avi')),
		shot(dana, name('3-chosen-dana')),
	]);
	await sees(status, '1 מתוך 1 קבוצות בחרו', 'the bar knows the group chose');
	await sees(primary, 'מעבר לסבב הדיבור', 'the teacher may open the speaking');
	await primary.click();
	await Promise.all(phones.map((page) => page.getByTestId('needs-speaker').waitFor()));
	await sees(questionOf(noa), first, 'the question stays above the speaker');
	await sees(cards.first(), first, 'the stage shows a question of the teacher');
	check(
		'nothing to scroll while speaking',
		(await Promise.all(phones.map(fitsPhone))).every(Boolean),
	);
	await Promise.all([
		...phones.map((page, i) => shot(page, name(`4-speak-${i}`))),
		shot(teacher, name('4-teacher-speak')),
	]);

	// ---- round 2: a student writes one
	await sees(primary, 'לשאלה הבאה', 'the button leads to the next question');
	await primary.click();
	await choices(noa).first().waitFor();
	check('the asked question is not offered again', (await choices(noa).count()) === 2);
	await sees(noa.locator('.frame__content'), 'סבב 2 מתוך 3', 'the phone says which round it is');
	await noa.waitForTimeout(SETTLE_MS);
	await dana.getByTestId('question-own').tap();
	await dana.getByTestId('question-text').fill('שאלה שלא נשלחה');
	await noa.getByTestId('question-own').tap();
	await noa.getByTestId('question-text').fill(OWN);
	await noa.waitForTimeout(400);
	await shot(noa, name('5-own'));
	await noa.getByTestId('question-send').tap();
	await sees(questionOf(avi), OWN, 'the group gets what one student wrote', 20_000);
	await sees(
		dana.getByTestId('question-taken'),
		'כבר בחר',
		'who was writing reads that another chose',
	);
	check('the writer does not read that', (await noa.getByTestId('question-taken').count()) === 0);
	const open = JSON.stringify([await readGame(), await readTables()]);
	check('the game doc never holds it', !JSON.stringify(await readGame()).includes(OWN));
	check('no doc of the class says who wrote it', !/writerOf|"uid"|chosenBy|askedBy/.test(open));
	await primary.click();
	await sees(cards.first(), 'שאלה משלנו', 'the stage says only that it is their own');
	check(
		'the stage never shows a student’s words',
		!(await teacher.locator('body').innerText()).includes(OWN),
	);
	await shot(teacher, name('6-teacher-own'));

	// ---- the teacher reads it, and hides it
	const texts = await teacher.context().newPage();
	await texts.goto(`${new URL(teacher.url()).origin}/t/${mainId}?view=texts`);
	await sees(texts.getByTestId('texts-questions'), OWN, '"what they wrote" has the question');
	await sees(texts.getByTestId('texts-questions'), 'נועה', 'with who wrote it');
	await shot(texts, name('6-texts'));
	await cards.first().click();
	await teacher.getByTestId('hide-question').waitFor();
	await teacher.waitForTimeout(400);
	await shot(teacher, name('6-sheet'));
	await teacher.getByTestId('hide-question').click();
	await sees(questionOf(avi), 'השאלה הוחלפה', 'the group gets another question at once');
	check('one of the teacher’s', !(await questionOf(avi).textContent()).includes(OWN));
	await shot(avi, name('7-replaced'));
	await sees(texts.getByTestId('texts-questions'), 'מוסתר', 'and it is marked as hidden');
	await texts.close();
	await teacher.keyboard.press('Escape');

	// ---- round 3: the clock stands, and nobody chooses
	await primary.click();
	await choices(dana).first().waitFor();
	check('one question is left', (await choices(dana).count()) === 1);
	await dana.getByTestId('question-own').tap();
	check(
		'what was not sent is offered again',
		(await dana.getByTestId('question-text').inputValue()) === 'שאלה שלא נשלחה',
	);
	await shot(dana, name('8-draft-again'));
	await primary.click();
	await sees(questionOf(noa), 'לא נבחרה שאלה', 'nobody chose: the group gets one');
	await sees(questionOf(dana), 'לא נבחרה שאלה', 'and the text that was not sent stays unsent');
	await noa.reload({ waitUntil: 'domcontentloaded' });
	await sees(questionOf(noa), 'לא נבחרה שאלה', 'a reload lands on the same question');
	await shot(noa, name('8-auto'));

	const lior = await joinPhone('ליאור');
	await lior.getByTestId('late-join').click();
	if (isLate) {
		for (const n of [0, 1, 2]) await lior.getByTestId('need-row').nth(n).click();
		await shot(lior, name('9-late-picks'));
		await lior.getByTestId('late-picks').click();
	}
	await lior.getByTestId('late-done').click();
	await sees(questionOf(lior), 'השאלה שעל הפרק', 'a latecomer sees the group’s question');
	check(
		'no phone scrolls sideways',
		(await Promise.all([...phones, lior].map(noOverflow))).every(Boolean),
	);

	// ---- on to the next step, and back
	await sees(primary, 'פתיחת השלב הבא', 'after the last round the class goes on');
	await primary.click();
	// Before the needs round stands the explanation; her press ends it.
	if (!isLate) {
		await noa.getByTestId('needs-explain').waitFor();
		await primary.click();
	}
	await sees(
		noa.locator('.frame__instruction'),
		isLate ? 'איזה פתרון יענה על הצרכים?' : 'מה אתם צריכים מהפתרון?',
		'to its next step',
	);
	await openStep();
	await choices(noa).nth(2).waitFor();
	check('back at the questions all of them are free', (await choices(noa).count()) === 3);
	await teacher.setViewportSize({ width: 390, height: 844 });
	check('the stage fits a phone', await noOverflow(teacher));
	await shot(teacher, name('9-teacher-narrow'));
	await noa.evaluate(() =>
		localStorage.setItem('userConfig', JSON.stringify({ fontSize: 16, colorContrast: true })),
	);
	await noa.reload({ waitUntil: 'domcontentloaded' });
	await choices(noa).first().waitFor();
	await shot(noa, name('9-contrast'));
});
