// E2E of the needs of a needs game (architecture section 8, phase 6): a class of 24, four of
// them on real phones. They write, an unsent draft goes by itself, the AI mixes, the teacher
// reads and corrects, the class picks, and a latecomer picks too. The mix is real: functions/.env
// needs its key. Only made-up sentences.
//
//   node scripts/e2e-needs-needs.mjs [--shots=<folder>]   (what must run first: needs-e2e.mjs)
import { noOverflow, openNeedsE2e } from './needs-e2e.mjs';

const WITHOUT_PHONE = 20;
/** The mix waits for the last drafts, then has 40 s. */
const MIX_TIMEOUT_MS = 55_000;
const MOTION_MS = 400;
const SECONDS = {
	'waiting.countdown': 1,
	'opening.watch': 2,
	'side.choose': 90,
	'tables.seat': 90,
	'needs.round': 5,
	'needs.write': 90,
	'needsPick.review': 90,
	'needsPick.pick': 90,
	'groupProposal.round': 90,
};
const SENTENCES = [
	'שיהיה לי מקום לשבת בשקט',
	'מקום שקט לנוח בו',
	'שלא יעיפו עליי כדור כשאני הולך',
	'להרגיש בטוחה במגרש',
	'לשחק כדורגל כל יום',
	'שיהיה זמן לכדורגל',
	'שגם הבנות יקבלו את המגרש',
	'שכל כיתה תקבל תור הוגן',
	'שלא רק הגדולים יחליטו',
	'שיהיה משהו לעשות חוץ מכדורגל',
	'משחקים אחרים, לא רק כדור',
	'להיות עם החברים שלי',
	'לדבר עם חברות בלי רעש',
	'צל כשחם',
	'שלא יצעקו עליי',
	'שיהיו כללים ברורים',
	'שמישהו ישמור על הכללים',
	'שלא יוציאו אותי מהמשחק',
	'שכולם יוכלו להצטרף למשחק',
	'לרוץ ולהתפרק אחרי שיעורים',
];

const { mainId, db, check, joinPhone, openTeacher, play, readGame, sees, shot } =
	await openNeedsE2e({ seconds: SECONDS, students: WITHOUT_PHONE });

const stepOnPhone = (page) => page.locator('.needs-frame .frame__stage');
const rows = (page) => page.getByTestId('need-row');
const rawOf = async () =>
	(await db.collection('classRawNeeds').where('mainId', '==', mainId).get()).docs.map((d) => ({
		id: d.id,
		...d.data(),
	}));

/** The students without a phone wrote too. */
async function classWrites() {
	const subs = await db
		.collection('statementsSubscribe')
		.where('statementId', '==', mainId)
		.where('role', '==', 'member')
		.get();
	const wrote = new Set((await rawOf()).map(({ uid }) => uid));
	const silent = subs.docs
		.map((d) => d.data())
		.filter(({ userId, user }) => !wrote.has(userId) && !NAMES.includes(user?.displayName));
	const batch = db.batch();
	silent.slice(0, SENTENCES.length).forEach(({ userId, tableId }, i) =>
		batch.set(db.doc(`classRawNeeds/${mainId}--${userId}`), {
			mainId,
			uid: userId,
			tableId: tableId ?? '',
			text: SENTENCES[i],
			sentAt: Date.now() + i,
		}),
	);
	await batch.commit();
}
const NAMES = ['נועה', 'אבי', 'דנה', 'עומר'];

/** Drags a pick by its handle onto another pick's place. */
async function dragPick(page, from, to) {
	const grips = page.getByTestId('need-grip');
	const [start, end] = [await grips.nth(from).boundingBox(), await grips.nth(to).boundingBox()];
	const x = start.x + start.width / 2;
	await page.mouse.move(x, start.y + start.height / 2);
	await page.mouse.down();
	await page.mouse.move(x, end.y + end.height / 2 + Math.sign(to - from) * 6, { steps: 8 });
	await page.waitForTimeout(MOTION_MS);
	await shot(page, '6-phone-dragging');
	await page.mouse.up();
}

/** The language of the class, and one student's own. */
async function languages(teacher, noa, avi) {
	const pick = async (value) => {
		await teacher.getByTestId('needs-more').click();
		await teacher.getByTestId('needs-class-language').selectOption(value);
		await shot(teacher, `1-teacher-language-${value}`);
		await teacher.keyboard.press('Escape');
	};
	const isIn = (page, lang) =>
		page
			.waitForFunction((want) => document.documentElement.lang === want, lang)
			.then(
				() => true,
				() => false,
			);
	await pick('ar');
	check(
		'every phone follows the language of the class',
		(await isIn(noa, 'ar')) && (await isIn(avi, 'ar')),
	);
	await avi.locator('.language-button__select').selectOption('en');
	check('a student changes it for themselves', await isIn(avi, 'en'));
	await shot(avi, '1-phone-english');
	await pick('he');
	check('the class goes back to Hebrew', await isIn(noa, 'he'));
	check('but for the student who chose', await isIn(avi, 'en'));
	await avi.locator('.language-button__select').selectOption('he');
	await isIn(avi, 'he');
	await shot(avi, '1-phone-waiting');
}

/** The small code opens the large one, with the class code and the address. */
async function largeCode(teacher) {
	await teacher.getByTestId('needs-late').click();
	await sees(
		teacher.getByTestId('needs-join'),
		'class.wizcol.com',
		'the small code opens the large one',
	);
	await teacher.waitForTimeout(MOTION_MS);
	await shot(teacher, '4-teacher-large-code');
	const [panel, bar] = [
		await teacher.getByTestId('needs-join').boundingBox(),
		await teacher.getByTestId('needs-bar').boundingBox(),
	];
	check(
		'the large code fits above the bar',
		(await noOverflow(teacher)) && panel.y + panel.height <= bar.y,
		`${Math.round(panel.y + panel.height)} of ${Math.round(bar.y)}`,
	);
	await teacher.getByTestId('needs-late').click();
	await teacher.getByTestId('needs-join').waitFor({ state: 'hidden' });
}

await play(async () => {
	const teacher = await openTeacher();
	const primary = () => teacher.getByTestId('needs-primary').click();
	const status = teacher.getByTestId('needs-status');
	const phones = await Promise.all(NAMES.map(joinPhone));
	const [noa, avi, dana, omer] = phones;
	await languages(teacher, noa, avi);
	await primary();
	await sees(stepOnPhone(noa), 'בחירת צד', 'the class comes to the side');
	await primary();
	await Promise.all(phones.map((page) => page.getByTestId('needs-group').waitFor()));
	await largeCode(teacher);
	await primary();
	await noa.getByTestId('needs-explain').waitFor();
	await primary();

	// ---- step 5: each student writes a need
	await Promise.all(phones.map((page) => page.getByTestId('need-text').waitFor()));
	await noa.getByTestId('need-text').fill('מקום שקט לקרוא בו');
	await Promise.all([shot(noa, '5-phone-typed'), noa.getByTestId('need-send').click()]);
	await sees(noa.getByTestId('needs-write-state'), 'נשלח', 'a sentence is sent');
	await noa.reload({ waitUntil: 'domcontentloaded' });
	await noa.getByTestId('needs-write-state').waitFor();
	check(
		'it is there after a reload',
		(await noa.getByTestId('need-text').inputValue()) === 'מקום שקט לקרוא בו',
	);
	await avi.getByTestId('need-text').fill('זונה מטומטמת לכי תמותי');
	await avi.getByTestId('need-send').click();
	await sees(avi.locator('.needs-write__problem'), 'לא נשלח', 'hurtful words are refused');
	await shot(avi, '5-phone-refused');
	await avi.getByTestId('need-text').fill('שלא יקללו אותי במשחק');
	await avi.getByTestId('need-send').click();
	await sees(avi.getByTestId('needs-write-state'), 'נשלח', 'and other words are taken');
	await dana.getByTestId('need-text').fill('שיהיה תור הוגן למגרש');
	await classWrites();
	await sees(teacher.getByTestId('needs-sent'), '22/24', 'the stage counts the needs of the class');
	await sees(teacher.getByTestId('needs-not-yet'), 'עומר', 'and names who did not write');
	await sees(status, '22 מתוך 24', 'and so does the bar');
	await Promise.all([shot(teacher, '5-teacher'), shot(noa, '5-phone-sent')]);

	// ---- step 6: the mix
	await primary();
	await sees(omer.getByTestId('needs-preparing'), 'מכינים', 'the phones wait for the mix');
	await teacher.getByTestId('needs-mixing').waitFor();
	await Promise.all([shot(teacher, '6-teacher-mixing'), shot(omer, '6-phone-mixing')]);
	const from = Date.now();
	await teacher.getByTestId('needs-review').waitFor({ timeout: MIX_TIMEOUT_MS });
	console.info(`the mix took ${Math.round((Date.now() - from) / 1000)} s`);
	const raw = await rawOf();
	const danas = raw.find(({ text }) => text === 'שיהיה תור הוגן למגרש');
	check('the draft of a phone that did not send is in the mix', danas?.needsVersion === 1);
	const mixed = await readGame();
	check('there are up to ten needs', mixed.needs.length >= 5 && mixed.needs.length <= 10);
	check(
		'no student can be found on the game doc',
		raw.every(({ uid }) => !JSON.stringify(mixed).includes(uid)),
	);
	console.info(mixed.needs.map(({ text, sourceCount }) => `  ${sourceCount}  ${text}`).join('\n'));
	await teacher.waitForTimeout(MOTION_MS);
	await shot(teacher, '6-teacher-review');

	// ---- the teacher reads and corrects
	const cards = teacher.getByTestId('need-card');
	const joined = mixed.needs.findIndex(({ sourceCount }) => sourceCount > 1);
	await cards.nth(joined).click();
	const sheet = teacher.getByTestId('need-sheet');
	await sheet.getByTestId('need-wording').fill('תיקון של המורה');
	await sheet.getByTestId('need-save').click();
	await sees(cards.nth(joined), 'תיקון של המורה', 'the teacher rewords a need');
	await shot(teacher, '6-teacher-sheet');
	await sheet.getByTestId('need-split').first().click();
	await cards.nth(mixed.needs.length).waitFor();
	check('and takes a sentence out as a need of its own', true);
	await teacher.keyboard.press('Escape');
	await sheet.waitFor({ state: 'hidden' });

	await teacher.getByTestId('needs-more').click();
	await teacher.getByRole('button', { name: 'מה כתבו' }).click();
	await teacher.getByRole('button', { name: 'להציג עם השמות' }).click();
	const texts = teacher.getByTestId('needs-texts');
	await sees(texts, 'זונה', '“what they wrote” shows what was refused');
	await sees(texts, 'נועה', 'with the names');
	await shot(teacher, '6-teacher-texts');
	await teacher.getByTestId('texts-back').click();

	// ---- the pick
	await primary();
	await rows(noa).first().waitFor();
	const count = await rows(noa).count();
	await rows(noa).nth(4).click();
	await rows(noa).nth(3).click();
	await sees(noa.locator('.needs-pick__hint'), 'נשארו לבחור 1', 'the phone says what is left');
	await shot(noa, '6-phone-pick');
	await rows(noa).nth(4).click();
	await noa.getByTestId('pick-confirm').click();
	await sees(noa.getByTestId('needs-pick-state'), 'בחרתם', 'three are picked');
	const textAt = (n) => rows(noa).nth(n).locator('.needs-pick__text').textContent();
	const third = await textAt(2);
	await dragPick(noa, 2, 0);
	await noa.waitForTimeout(MOTION_MS);
	check('a pick is dragged to the top', (await textAt(0)) === third);
	await noa.waitForTimeout(MOTION_MS * 3);
	const top = await rows(noa).first().textContent();
	await noa.reload({ waitUntil: 'domcontentloaded' });
	await noa.getByTestId('needs-pick-state').waitFor();
	check('the picks are there after a reload', (await rows(noa).first().textContent()) === top);
	check('one need is marked as mine', (await noa.locator('.needs-pick__mine').count()) === 1);
	check('no need is lost', (await rows(noa).count()) === count);
	for (const page of [avi, dana]) {
		for (const n of [0, 1, 2]) await rows(page).nth(n).click();
	}
	await sees(status, '3 מתוך 24', 'the bar counts who picked');
	await sees(teacher.getByTestId('needs-picked'), '3 מתוך 24', 'and so does the stage');
	await sees(teacher.getByTestId('needs-not-yet'), 'עומר', 'which names who did not pick');
	const [names, bar] = [
		await teacher.getByTestId('needs-not-yet').boundingBox(),
		await teacher.getByTestId('needs-bar').boundingBox(),
	];
	check(
		'the names show above the bar',
		names.y + names.height <= bar.y,
		`${Math.round(names.y + names.height)} of ${Math.round(bar.y)}`,
	);
	await Promise.all([shot(teacher, '6-teacher-pick'), shot(noa, '6-phone-picked')]);
	check('no phone scrolls sideways', await noOverflow(noa));
	check('nor does the stage', await noOverflow(teacher));

	// ---- step 7: the points, and a latecomer
	await primary();
	await sees(stepOnPhone(noa), 'הצעת הקבוצה', 'the class goes on');
	await teacher.waitForFunction(() => true);
	let game = await readGame();
	for (let i = 0; i < 20 && game.needs[0].points === undefined; i++) {
		await teacher.waitForTimeout(250);
		game = await readGame();
	}
	const total = game.needs.reduce((sum, { points }) => sum + points, 0);
	check('three students gave 4.5 points each', total === 13.5, `${total}`);
	check('the needs are closed', game.needsState === 'frozen');
	const late = await joinPhone('מאיה');
	await late.getByTestId('late-join').click();
	await rows(late).first().waitFor();
	for (const n of [0, 1, 2]) await rows(late).nth(n).click();
	await shot(late, '7-phone-late-picks');
	await late.getByTestId('late-picks').click();
	await sees(late.getByTestId('needs-group'), 'מאיה', 'a latecomer picks and is seated');
	const choices = await db.collection('classNeedChoices').where('mainId', '==', mainId).get();
	check('her picks are kept', choices.docs.filter((d) => d.data().late).length === 1);
});
