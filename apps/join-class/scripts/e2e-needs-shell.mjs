// E2E of the needs game's shell (architecture section 8, phase 4): one teacher and two phones.
// A game that runs itself: the clock moves everyone, and a phone that reloads comes back to the
// same step with the same time left. The groups have a script of their own (e2e-needs-groups.mjs).
//
//   node scripts/e2e-needs-shell.mjs [--shots=<folder>]   (what must run first: needs-e2e.mjs)
import { TIMEOUT, noOverflow, openNeedsE2e } from './needs-e2e.mjs';

const MOTION_MS = 400;
const SECONDS = {
	'waiting.countdown': 4,
	'opening.watch': 4,
	'side.choose': 8,
	'tables.seat': 3,
	'needs.round': 14,
	'needs.write': 60,
};

const { check, joinPhone, openTeacher, play, readGame, sees, shot } = await openNeedsE2e({
	seconds: SECONDS,
});

const stepOnPhone = (page) => page.locator('.needs-frame .frame__stage');
const stageTitle = (page) => page.getByTestId('needs-stage-title');
const digitsOf = async (scope) =>
	(await scope.locator('.needs-clock__digits').first().textContent()) ?? '';
await play(async () => {
	const teacher = await openTeacher();
	check(
		'the teacher sees nine circles',
		(await teacher.locator('.needs-steps__circle').count()) === 9,
	);

	// ---- step 1: the class comes in
	const [noa, avi] = await Promise.all([joinPhone('נועה'), joinPhone('אבי')]);
	await sees(noa.getByTestId('needs-waiting'), 'המשחק מוכן', 'a phone says when it holds the game');
	await sees(
		teacher.getByTestId('needs-status'),
		'2 נכנסו · 2 מוכנים',
		'the bar counts who is in and ready',
	);
	await sees(
		teacher.getByTestId('needs-joined'),
		'2',
		'the stage shows the code and how many are in',
	);
	await Promise.all([shot(teacher, '1-teacher'), shot(noa, '1-phone')]);

	// ---- the clock moves everyone
	await teacher.getByTestId('needs-primary').click();
	await sees(noa.getByTestId('needs-waiting'), 'עוד רגע מתחילים', 'the start reaches the phones');
	await Promise.all(
		[noa, avi].map((page, i) =>
			sees(stepOnPhone(page), 'פתיחה', `phone ${i + 1} moves by itself to the opening`),
		),
	);
	await sees(stageTitle(teacher), 'פתיחה', 'the stage moves too');
	await Promise.all([shot(teacher, '2-teacher'), shot(noa, '2-phone')]);
	await sees(stepOnPhone(noa), 'בחירת צד', 'the phones move by themselves to the side');

	// ---- step 3: a side is chosen, the clock is stopped, a phone reloads
	await teacher.getByTestId('needs-clock-toggle').click();
	await sees(
		noa.locator('.needs-clock__label'),
		'השעון עומד',
		'a stopped clock stands on the phones',
	);
	const thumb = noa.locator('input[type=range]');
	await thumb.focus();
	await thumb.press('ArrowRight');
	await sees(noa.getByTestId('needs-side-state'), 'בחרתם', 'a side saves by itself');
	await sees(
		teacher.getByTestId('needs-status'),
		'1 מתוך 2 בחרו',
		'the bar counts who chose, not what',
	);
	await avi.reload({ waitUntil: 'domcontentloaded' });
	await sees(stepOnPhone(avi), 'בחירת צד', 'a phone that reloads is back at the same step');
	await avi.locator('.needs-clock__digits').waitFor({ timeout: TIMEOUT });
	const [onPhone, onStage] = [await digitsOf(avi), await digitsOf(teacher)];
	check('with the same time left', onPhone === onStage, `${onPhone} / ${onStage}`);
	await Promise.all([shot(teacher, '3-teacher'), shot(noa, '3-phone')]);
	check(
		'no phone and no stage scrolls sideways',
		(await noOverflow(noa)) && (await noOverflow(teacher)),
	);

	// ---- the card of a step
	await teacher.getByTestId('needs-step-8').click();
	await sees(teacher.getByTestId('needs-peek'), 'תוצאות', 'a circle opens the card of its step');
	await teacher.waitForTimeout(MOTION_MS);
	await shot(teacher, '3-teacher-card');
	await teacher.keyboard.press('Escape');
	await teacher.getByTestId('needs-peek').waitFor({ state: 'detached' });
	check('Escape closes the card', true);
	check('and the class stays', (await readGame()).stepIndex === 2);
	await teacher.getByTestId('needs-clock-toggle').click();

	// ---- step 5
	await sees(stepOnPhone(noa), 'צרכים', 'the clock takes the class to step 5', 40_000);
	await Promise.all([shot(teacher, '5-teacher'), shot(noa, '5-phone')]);

	// ---- back one step, a minute more, pause, end
	await teacher.getByTestId('needs-back').click();
	await sees(teacher.getByTestId('needs-peek'), 'הקבוצות נשארות', 'a back move says what is kept');
	await teacher.getByTestId('needs-peek-go').click();
	await sees(stageTitle(teacher), 'חלוקה לקבוצות', 'and takes the class back');
	await teacher.getByTestId('needs-clock-add').click();
	await teacher.waitForFunction(
		() =>
			document.querySelector('.needs-stage .needs-clock__digits')?.textContent?.startsWith('1:'),
		null,
		{ timeout: TIMEOUT },
	);
	check('a minute is added', true);
	await teacher.getByTestId('needs-more').click();
	await shot(teacher, '4-teacher-more');
	await teacher.getByRole('button', { name: 'השהיית המשחק' }).click();
	await sees(noa.locator('.lesson-state'), 'המשחק בהפסקה', 'a paused game reaches the phones');
	await sees(teacher.locator('.needs-stage'), 'המגרש', 'the stage keeps the question in a pause');
	await shot(teacher, '4-teacher-paused');
	await teacher.getByTestId('needs-primary').click();
	await sees(stepOnPhone(noa), 'חלוקה לקבוצות', 'and goes on from the same step');
	await teacher.getByTestId('needs-more').click();
	await teacher.getByRole('button', { name: 'סיום המשחק' }).click();
	await teacher.locator('dialog[open] .confirm-dialog__actions .btn').last().click();
	await sees(noa.locator('.lesson-state'), 'המשחק הסתיים', 'the end reaches the phones');
	await sees(
		teacher.getByTestId('needs-primary'),
		'חזרה אל',
		'the teacher is offered the way back',
	);
	await shot(teacher, '9-teacher-ended');
});
