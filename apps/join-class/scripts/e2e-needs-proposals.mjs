// E2E of the proposals of a needs game (architecture section 8, phases 7 and 8): a class of 24,
// four of them on real phones. A group writes with one pen, the AI checks it, a draft nobody sent
// goes by itself, each student compares proposals without names, and the class gets its results.
// The check is real: functions/.env needs its key. Only made-up sentences.
//
//   node scripts/e2e-needs-proposals.mjs [--shots=<folder>]   (what must run first: needs-e2e.mjs)
import { noOverflow, openNeedsE2e } from './needs-e2e.mjs';

const WITHOUT_PHONE = 20;
const CHECK_TIMEOUT_MS = 30_000;
const MOTION_MS = 500;
const SECONDS = {
	'waiting.countdown': 1,
	'opening.watch': 2,
	'side.choose': 90,
	'tables.seat': 90,
	'groupProposal.round': 90,
	'groupProposal.write': 300,
	'compare.place': 300,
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
];
const DRAFTS = [
	'כל יום כיתה אחרת מקבלת את המגרש לפי לוח קבוע.',
	'חצי מגרש לכדורגל וחצי למשחקים אחרים.',
	'פינה שקטה עם ספסלים ליד הגדר, רחוק מהכדור.',
	'ועדה מכל הכיתות קובעת תור ושומרת על הכללים.',
	'ביום שלישי המגרש של הבנות.',
	'רשת סביב המגרש כדי שהכדור לא יפגע באף אחד.',
	'שתי הפסקות כדורגל בשבוע לכל שכבה.',
	'תורנים מכל כיתה מחלקים את המגרש.',
];
const OURS =
	'חצי מגרש לכדורגל לפי תור קבוע בין הכיתות, חצי למשחקים אחרים, ופינה שקטה עם ספסלים מאחורי רשת.';
const NAMES = ['נועה', 'אבי', 'דנה', 'עומר'];

const { mainId, db, check, joinPhone, openTeacher, play, readGame, sees, shot } =
	await openNeedsE2e({ seconds: SECONDS, students: WITHOUT_PHONE });

const byMain = async (name) => (await db.collection(name).where('mainId', '==', mainId).get()).docs;
const textBody = (text) => ({ form: 'text', text });

async function contrast(page, on) {
	await page.evaluate(
		(value) =>
			localStorage.setItem('userConfig', JSON.stringify({ fontSize: 16, colorContrast: value })),
		on,
	);
	await page.reload({ waitUntil: 'domcontentloaded' });
}

/** Drags a proposal's letter to a need, as a finger does. */
async function drag(page, offer, slot) {
	const target = page.getByTestId('need-slot').nth(slot);
	await target.scrollIntoViewIfNeeded();
	const grip = page.getByTestId('offer-grip').nth(offer);
	await grip.scrollIntoViewIfNeeded();
	const from = await grip.boundingBox();
	await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
	await page.mouse.down();
	await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2 + 30, { steps: 4 });
	// The need may be under the screen: the list scrolls while the finger waits at its edge.
	const { height } = page.viewportSize();
	for (let i = 0; i < 60; i++) {
		const box = await target.boundingBox();
		const middle = box.y + box.height / 2;
		const y = Math.min(middle, height - 150);
		await page.mouse.move(box.x + box.width / 2, y + (i % 2));
		if (middle < height - 170) break;
		await page.waitForTimeout(60);
	}
	await page.waitForTimeout(150);
	const box = await target.boundingBox();
	await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
	await page.waitForTimeout(100);
	await shot(page, '8-phone-dragging');
	await page.mouse.up();
}

await play(async () => {
	const teacher = await openTeacher();
	const primary = () => teacher.getByTestId('needs-primary').click();
	const status = teacher.getByTestId('needs-status');
	const goTo = async (step) => {
		await teacher.getByTestId(`needs-step-${step - 1}`).click();
		await teacher.getByTestId('needs-peek-go').click();
	};
	const phones = await Promise.all(NAMES.map(joinPhone));
	await primary();
	await Promise.all(phones.map((page) => page.locator('input[type=range]').waitFor()));
	await primary();
	await Promise.all(phones.map((page) => page.getByTestId('needs-group').waitFor()));

	// The needs are made in e2e-needs-needs.mjs; here they are given.
	await db.doc(`classNeedsGames/${mainId}`).update({
		// The last ones matter most: the lists do not stand in the order of the numbers.
		needs: NEEDS.map((text, i) => ({ needId: `n${i + 1}`, text, sourceCount: 2, points: i })),
		needsState: 'proposed',
		needsVersion: 1,
	});
	const { groups } = await readGame();
	const tables = (await byMain('classTables')).map((d) => d.data());
	const uidOf = {};
	for (const { user, userId } of (
		await db.collection('statementsSubscribe').where('statementId', '==', mainId).get()
	).docs.map((d) => d.data())) {
		if (NAMES.includes(user?.displayName)) uidOf[user.displayName] = userId;
	}
	const tableOf = (name) => tables.find(({ memberUids }) => memberUids.includes(uidOf[name]));
	const [noa] = phones;
	const ours = tableOf('נועה');

	// ---- step 7: the group writes
	await goTo(7);
	await noa.getByTestId('needs-speaker').waitFor();
	const first = (page, id) => page.getByTestId(id).locator('li').first();
	const topNeed = NEEDS[NEEDS.length - 1];
	await sees(
		first(noa, 'needs-priority'),
		topNeed,
		'the phone lists the most important need first',
	);
	await sees(first(teacher, 'stage-priorities'), topNeed, 'and so does the stage');
	await Promise.all([shot(noa, '7-phone-talk'), shot(teacher, '7-teacher-talk')]);
	await primary();
	await sees(noa.getByTestId('ours-pen'), 'מי כותב ראשון', 'the group asks who writes first');
	await Promise.all([shot(noa, '7-phone-who-first'), shot(teacher, '7-teacher-empty')]);
	await noa.getByTestId('pen-take').click();
	await noa.getByTestId('ours-text').fill(OURS);
	await sees(noa.locator('.needs-ours__words'), 'מתוך 45', 'the words are counted');
	await noa.getByTestId('ours-check').click();
	await noa.getByTestId('ours-coverage').waitFor({ timeout: CHECK_TIMEOUT_MS });
	const said = await noa.getByTestId('ours-coverage').textContent();
	check('the check says what the text answers', /עונה על [3-8] מתוך 8/.test(said), said);
	await noa.waitForTimeout(MOTION_MS);
	await shot(noa, '7-phone-checked');

	const mate = phones.find((_, i) => i > 0 && tableOf(NAMES[i]).tableId === ours.tableId);
	if (mate) await sees(mate.getByTestId('ours-live'), 'פינה שקטה', 'a mate reads it live');
	const other = phones.findIndex((_, i) => i > 0 && tableOf(NAMES[i]).tableId !== ours.tableId);
	const reader = phones[other];
	const theirs = tableOf(NAMES[other]);
	await db.doc(`classTables/${theirs.tableId}`).update({
		writerUid: theirs.memberUids.find((uid) => uid !== uidOf[NAMES[other]]),
	});
	const drafted = tables.filter(({ tableId }) => tableId !== ours.tableId);
	await Promise.all(
		drafted.map(({ tableId, memberUids }, i) =>
			db.doc(`classGroupProposals/${tableId}`).set(
				{
					mainId,
					tableId,
					draft: textBody(DRAFTS[i % DRAFTS.length]),
					draftAt: Date.now(),
					draftBy: memberUids.find((uid) => uid !== uidOf[NAMES[other]]),
				},
				{ merge: true },
			),
		),
	);
	await sees(reader.getByTestId('ours-pen'), 'העט אצל', 'a reader sees who has the pen');
	await reader.getByTestId('ours-check').click();
	await reader.getByTestId('ours-match').waitFor({ timeout: CHECK_TIMEOUT_MS });
	await sees(reader.getByTestId('ours-match'), '%', 'a reader checks too, and sees the match');
	await shot(reader, '7-phone-reader');

	await noa.getByTestId('ours-send').click();
	await sees(noa.getByTestId('ours-state'), 'נשלח', 'the group sends');
	await sees(status, `1 מתוך ${groups.length} קבוצות שלחו`, 'the bar counts the groups');
	await sees(teacher.getByTestId('stage-best'), '%', 'the stage shows the best proposal');
	await Promise.all([shot(noa, '7-phone-sent'), shot(teacher, '7-teacher')]);
	await noa.reload({ waitUntil: 'domcontentloaded' });
	await sees(noa.getByTestId('ours-state'), 'נשלח', 'it is there after a reload');
	await noa.getByTestId('pen-give').click();
	await noa.getByTestId('pen-take').waitFor();
	check('the pen is passed on', true);
	check('no phone scrolls sideways', (await noOverflow(noa)) && (await noOverflow(reader)));

	await teacher.getByTestId('needs-more').click();
	await teacher.getByRole('button', { name: 'מה כתבו' }).click();
	await teacher.getByRole('button', { name: 'להציג עם השמות' }).click();
	await sees(teacher.getByTestId('texts-proposals'), 'פינה שקטה', '“what they wrote” has it');
	await shot(teacher, '7-teacher-texts');
	await teacher.getByTestId('texts-back').click();

	// ---- step 8: the class compares
	await primary();
	await Promise.all(phones.map((page) => page.getByTestId('offer').first().waitFor()));
	await sees(status, `0 מתוך ${WITHOUT_PHONE + NAMES.length} סיימו`, 'the bar counts who compared');
	const sent = Object.keys((await readGame()).sent);
	check('every draft was taken', sent.length === groups.length, `${sent.length}`);
	const sets = await byMain('classComparisons');
	check('everyone got a set', sets.length === WITHOUT_PHONE + NAMES.length, `${sets.length}`);
	check(
		'the proposals in a set do not say which group wrote them',
		sets.every(
			(d) => !tables.some(({ tableId }) => JSON.stringify(d.data().dealt).includes(tableId)),
		),
	);
	const mine = sets.find((d) => d.data().uid === uidOf['נועה']).data();
	check(
		'and nobody gets the proposal of their own group',
		!JSON.stringify(mine.dealt).includes('מאחורי רשת'),
	);
	await Promise.all([shot(noa, '8-phone'), shot(teacher, '8-teacher')]);
	const slots = noa.getByTestId('need-slot');
	await drag(noa, 1, 0);
	await sees(slots.first(), 'הצעה ב', 'a proposal is dragged to a need');
	await noa.getByTestId('offer').first().click();
	const rows = await slots.count();
	for (let i = 1; i < rows; i++) await slots.nth(i).click();
	await sees(noa.getByTestId('compare-state'), 'סיימתם', 'and placed by taps');
	await noa.waitForTimeout(MOTION_MS);
	await shot(noa, '8-phone-placed');
	await noa.reload({ waitUntil: 'domcontentloaded' });
	await sees(slots.first(), 'הצעה ב', 'the placements are there after a reload');
	check('no phone scrolls sideways', await noOverflow(noa));

	// Everyone else likes our proposal best, wherever it was dealt.
	const others = sets.filter((d) => d.data().uid !== uidOf['נועה']);
	await Promise.all(
		others.map((d) => {
			const { rows: needIds, dealt } = d.data();
			const best =
				dealt.find(({ body }) => JSON.stringify(body).includes('מאחורי רשת')) ?? dealt[0];

			return d.ref.update({
				placements: Object.fromEntries(needIds.map((id) => [id, best.key])),
				doneAt: Date.now(),
			});
		}),
	);
	await sees(
		teacher.getByTestId('stage-compared'),
		`${WITHOUT_PHONE + NAMES.length} מתוך`,
		'the stage counts them all',
	);

	// ---- step 9: the results
	await primary();
	await teacher.getByTestId('stage-winner').waitFor({ timeout: CHECK_TIMEOUT_MS });
	const { results } = await readGame();
	check('our proposal wins', results.winnerIds.join() === ours.tableId, results.winnerIds.join());
	await sees(teacher.getByTestId('stage-winner'), 'מאחורי רשת', 'the stage shows it');
	await sees(noa.getByTestId('result-place'), 'ניצחה', 'the group reads that it won');
	await sees(reader.getByTestId('result-place'), 'מקום', 'another group reads its place');
	await teacher.waitForTimeout(MOTION_MS);
	await Promise.all([
		shot(teacher, '9-teacher'),
		shot(noa, '9-phone-won'),
		shot(reader, '9-phone'),
	]);
	check('the stage does not scroll sideways', await noOverflow(teacher));

	// ---- the same screens in high contrast, and the stage on a phone
	await Promise.all([contrast(teacher, true), contrast(noa, true)]);
	await teacher.getByTestId('stage-winner').waitFor();
	await noa.getByTestId('result-place').waitFor();
	await Promise.all([shot(teacher, '9-teacher-contrast'), shot(noa, '9-phone-contrast')]);
	await goTo(8);
	await noa.getByTestId('offer').first().waitFor();
	await shot(noa, '8-phone-contrast');
	check('going back keeps what was placed', (await slots.first().textContent()).includes('הצעה ב'));
	await goTo(7);
	await noa.getByTestId('ours-live').waitFor();
	await teacher.getByTestId('stage-best').waitFor();
	await Promise.all([shot(noa, '7-phone-contrast'), shot(teacher, '7-teacher-contrast')]);
	check('the results leave with step 9', (await readGame()).results === undefined);
	await teacher.setViewportSize({ width: 390, height: 844 });
	check('the stage fits a phone', await noOverflow(teacher));
	await shot(teacher, '7-teacher-narrow');
});
