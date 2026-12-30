// E2E of the groups of a needs game (architecture section 8, phase 5): a class of 27, four of them
// on real phones. The server seats everyone, a round needs no write, whoever comes late is seated
// by themself at steps 4, 5 and 7, and the teacher moves a student.
//
//   node scripts/e2e-needs-groups.mjs [--shots=<folder>]   (what must run first: needs-e2e.mjs)
import { TIMEOUT, noOverflow, openNeedsE2e } from './needs-e2e.mjs';

const WITHOUT_PHONE = 23;
const ROUND_S = 30;
/** A pair shares the round in two, so a turn may take half of it. */
const TURN_MS = (ROUND_S / 2 + 4) * 1000;
const MOTION_MS = 400;
const SECONDS = {
	'waiting.countdown': 2,
	'opening.watch': 3,
	'side.choose': 90,
	'tables.seat': 90,
	'needs.round': ROUND_S,
	'needs.write': 90,
	'groupProposal.round': 90,
	'groupProposal.write': 90,
};

const { mainId, db, check, joinPhone, openTeacher, play, readGame, sees, shot } =
	await openNeedsE2e({ seconds: SECONDS, students: WITHOUT_PHONE });

const groupOn = (page) => page.getByTestId('needs-group');
const badgeOn = (page) => page.getByTestId('needs-badge');
const stepOnPhone = (page) => page.locator('.needs-frame .frame__stage');
const cards = (page) => page.getByTestId('needs-group-card');
const readTables = async () =>
	(await db.collection('classTables').where('mainId', '==', mainId).get()).docs.map((d) =>
		d.data(),
	);
const lastWrite = async () => Math.max(...(await readTables()).map((table) => table.updatedAt));

/** The last card ends above the teacher's bar: nobody has to scroll to find a name. */
const fitsStage = async (page) => {
	const last = await cards(page).last().boundingBox();
	const bar = await page.getByTestId('needs-bar').boundingBox();

	return last.y + last.height <= bar.y;
};

async function contrast(page, on) {
	await page.evaluate(
		(value) =>
			localStorage.setItem('userConfig', JSON.stringify({ fontSize: 16, colorContrast: value })),
		on,
	);
	await page.reload({ waitUntil: 'domcontentloaded' });
}

await play(async () => {
	const teacher = await openTeacher();
	/** The teacher opens a step from its circle. */
	const goTo = async (step) => {
		await teacher.getByTestId(`needs-step-${step - 1}`).click();
		await teacher.getByTestId('needs-peek-go').click();
	};
	/** Comes in while the class is at a later step: a question at most, then a seat. */
	const comesLate = async (name, step) => {
		const page = await joinPhone(name);
		const from = Date.now();
		await page.getByTestId('late-join').click();
		if (step >= 7) {
			for (const n of [0, 1, 2]) await page.getByTestId('need-row').nth(n).click();
			await page.getByTestId('late-picks').click();
		}
		await sees(groupOn(page), name, `${name} comes at step ${step} and is seated`);
		check('within seconds', Date.now() - from < TIMEOUT, `${Date.now() - from} ms`);

		return page;
	};

	const phones = await Promise.all(['נועה', 'אבי', 'דנה', 'עומר'].map(joinPhone));
	const [noa, avi] = phones;
	await teacher.getByTestId('needs-primary').click();
	await sees(stepOnPhone(noa), 'בחירת צד', 'the class comes to the side');
	await Promise.all(
		phones.map(async (page, i) => {
			const thumb = page.locator('input[type=range]');
			await thumb.focus();
			await thumb.press(i % 2 ? 'ArrowRight' : 'ArrowLeft');
			await sees(page.getByTestId('needs-side-state'), 'בחרתם', `phone ${i + 1} chose`);
		}),
	);

	// ---- step 4: groups
	await teacher.getByTestId('needs-primary').click();
	await Promise.all(phones.map((page) => sees(groupOn(page), 'שולחן', 'a phone shows its group')));
	await sees(
		teacher.getByTestId('needs-status'),
		'27 מתוך 27 בקבוצות',
		'the bar counts the seated',
	);
	check('nine groups on the stage', (await cards(teacher).count()) === 9);
	const { groups } = await readGame();
	const sizes = groups.map(({ size }) => size);
	check(
		'of three each',
		sizes.every((size) => size === 3),
		sizes.join(),
	);
	check('no two names alike', new Set(groups.map(({ nameIndex }) => nameIndex)).size === 9);
	const written = JSON.stringify([await readTables(), groups]);
	check('nobody can read a side', !/"side"|camp|bucket/.test(written));
	await Promise.all([shot(teacher, '4-teacher'), shot(noa, '4-phone')]);

	// ---- the sheet of a group
	const noaTable = Number((await badgeOn(noa).textContent()).match(/שולחן (\d+)/)[1]);
	const target = noaTable === 9 ? 1 : 9;
	await cards(teacher)
		.nth(noaTable - 1)
		.click();
	const sheet = teacher.getByTestId('needs-sheet');
	await sees(sheet, 'נועה', 'a card opens the sheet of its group');
	await teacher.waitForTimeout(MOTION_MS);
	await shot(teacher, '4-teacher-sheet');
	const targetId = groups.find(({ n }) => n === target).tableId;
	await sheet.getByLabel('העברה לקבוצה אחרת: נועה').selectOption(targetId);
	await sees(badgeOn(noa), `שולחן ${target}`, 'a moved student reads the new group');
	await teacher.keyboard.press('Escape');
	await sheet.waitFor({ state: 'hidden' });
	check('Escape closes the sheet', true);

	const maya = await comesLate('מאיה', 4);
	await shot(maya, '4-phone-late-seated');
	await sees(teacher.getByTestId('needs-status'), '28 מתוך 28', 'the bar counts the latecomer');

	// ---- divide again
	await teacher.getByTestId('needs-more').click();
	await teacher.getByRole('button', { name: 'חלוקה מחדש' }).click();
	await teacher.getByTestId('console-confirm-yes').click();
	await teacher.waitForFunction(
		() => document.querySelectorAll('[data-testid=needs-group-card]').length === 10,
	);
	check('the class is divided again into ten groups', true);

	// ---- step 5: a round nobody writes to
	await teacher.getByTestId('needs-primary').click();
	await avi.getByTestId('needs-explain').waitFor();
	await teacher.getByTestId('needs-primary').click();
	await sees(avi.getByTestId('needs-speaker'), /./, 'the round begins on the phones');
	const before = await lastWrite();
	const table = Number((await badgeOn(avi).textContent()).match(/שולחן (\d+)/)[1]);
	const onStage = cards(teacher)
		.nth(table - 1)
		.locator('.needs-groups__member--speaks');
	const onPhone = avi.locator('.needs-turns__row--now .needs-turns__name span');
	const [first, firstOnStage] = [await onPhone.textContent(), await onStage.textContent()];
	check('phone and stage name one speaker', first === firstOnStage, `${first} / ${firstOnStage}`);
	await Promise.all([shot(teacher, '5-teacher'), ...phones.map((p, i) => shot(p, `5-phone-${i}`))]);
	check('ten groups fit on the stage', await fitsStage(teacher));
	await avi.waitForFunction(
		(name) =>
			document.querySelector('.needs-turns__row--now .needs-turns__name span')?.textContent !==
			name,
		first,
		{ timeout: TURN_MS },
	);
	check('the turn passes by itself', true);
	await teacher.getByTestId('needs-clock-toggle').click();
	await avi.locator('.needs-clock--stopped').waitFor();
	const digits = () => avi.locator('.needs-speaker__digits').textContent();
	const stood = await digits();
	await avi.waitForTimeout(2_000);
	check('a stopped clock stops the speaker too', (await digits()) === stood, stood);
	check('no table was written', (await lastWrite()) === before);

	const lior = await joinPhone('ליאור');
	await lior.getByTestId('late-join').waitFor();
	await shot(lior, '5-phone-late');
	await lior.getByTestId('late-join').click();
	await sees(groupOn(lior), 'ליאור', 'a latecomer at step 5 is seated');
	await lior.getByTestId('late-done').click();
	await sees(lior.locator('.needs-turns__row').last(), 'ליאור', 'and speaks last');
	check('no phone scrolls sideways', (await noOverflow(avi)) && (await noOverflow(lior)));

	// ---- step 7, and back to step 3
	// Without class needs the server opens no proposal: e2e-needs-needs.mjs makes them for real.
	await db.doc(`classNeedsGames/${mainId}`).update({
		needs: [1, 2, 3].map((n) => ({ needId: `n${n}`, text: `צורך לדוגמה ${n}`, sourceCount: 1 })),
		needsState: 'proposed',
		needsVersion: 1,
	});
	await goTo(7);
	await sees(stepOnPhone(avi), 'הצעת הקבוצה', 'the class is at the proposal');
	await sees(
		avi.locator('.frame__instruction'),
		'איזה פתרון יענה על הצרכים?',
		'which begins with a round',
	);
	await comesLate('שירה', 7);
	await Promise.all([shot(teacher, '7-teacher'), shot(avi, '7-phone')]);
	await Promise.all([contrast(teacher, true), contrast(avi, true)]);
	await cards(teacher).first().waitFor();
	await avi.getByTestId('needs-speaker').waitFor();
	await Promise.all([shot(teacher, '7-teacher-contrast'), shot(avi, '7-phone-contrast')]);
	await teacher.setViewportSize({ width: 390, height: 844 });
	check('the stage fits a phone', await noOverflow(teacher));
	await shot(teacher, '7-teacher-narrow');
	await contrast(teacher, false);
	await teacher.getByTestId('needs-bar').waitFor();
	await shot(teacher, '7-teacher-narrow-night');
	await goTo(3);
	await sees(
		avi.getByTestId('needs-side-state'),
		'הקבוצות כבר חולקו',
		'back at step 3 the groups stay',
	);
});
