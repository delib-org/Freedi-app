// E2E of the needs game's shell (architecture section 8, phase 4): one teacher and three phones.
// A game that runs itself: the clock moves everyone, a phone that reloads comes back to the same
// step, one that joins late lands on the class's step with the same time left.
//
//   Emulators with the functions built (auth, firestore, functions), the app on JOIN_CLASS_URL with
//   the matching VITE_EMULATOR_*_PORT, and E2E_AUTH_PORT / E2E_FIRESTORE_PORT for this script:
//   node scripts/e2e-needs-shell.mjs [--shots=<folder>]
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { BASE_URL, PROJECT_ID } from './e2e-env.mjs';
import { signInTeacher } from './e2e-auth.mjs';

const TIMEOUT = 10_000;
const CLOCK_TOLERANCE_S = 1;
const MOTION_MS = 400;
const SECONDS = {
	'waiting.countdown': 4,
	'opening.watch': 4,
	'side.choose': 8,
	'tables.seat': 3,
	'needs.round': 14,
	'needs.write': 60,
};
const QUESTION = 'איך נחלק את המגרש בהפסקות?';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..', '..');
const shots = process.argv.find((arg) => arg.startsWith('--shots='))?.split('=')[1];
if (shots) mkdirSync(shots, { recursive: true });

let failures = 0;
function check(label, ok, detail = '') {
	console.info(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`);
	if (!ok) failures += 1;
}

// ---- seed ------------------------------------------------------------------------------
const run = (cwd, args) =>
	execFileSync('npx', ['tsx', ...args], { cwd, env: process.env, stdio: 'pipe' });
run(root, ['apps/join-class/scripts/seed-classroom.ts', '--step=0', '--students=0']);
const {
	mainId,
	classCode,
	teacher: { uid: teacherUid },
} = JSON.parse(readFileSync(join(here, '.seed-output.json'), 'utf8'));
run(join(root, 'functions'), [
	'scripts/needsGame/seedGame.ts',
	mainId,
	JSON.stringify(SECONDS),
	QUESTION,
]);

const { getApps, initializeApp } = await import('firebase-admin/app');
const { getFirestore } = await import('firebase-admin/firestore');
const db = getFirestore(getApps()[0] ?? initializeApp({ projectId: PROJECT_ID }));
const readGame = async () => (await db.doc(`classNeedsGames/${mainId}`).get()).data();

// ---- the screens -----------------------------------------------------------------------
// E2E_CHANNEL=chrome uses the installed Google Chrome when Playwright's own is not downloaded.
const channel = process.env.E2E_CHANNEL;
const browser = await chromium.launch(channel ? { channel } : {});
const errors = [];
async function open(name, viewport, mobile) {
	const context = await browser.newContext({
		viewport,
		locale: 'he-IL',
		isMobile: mobile,
		hasTouch: mobile,
	});
	const page = await context.newPage();
	page.setDefaultTimeout(TIMEOUT);
	page.on('pageerror', (error) => errors.push(`${name}: ${error.message}`));

	return page;
}
const stepOnPhone = (page) => page.locator('.needs-frame .frame__stage');
const stageTitle = (page) => page.getByTestId('needs-stage-title');
const digitsOf = async (scope) =>
	(await scope.locator('.needs-clock__digits').first().textContent()) ?? '';
const secondsOf = (digits) => {
	const [minutes, seconds] = digits.split(':').map(Number);

	return minutes * 60 + seconds;
};
async function shot(page, name) {
	if (shots) await page.screenshot({ path: join(shots, `${name}.png`) });
}
async function sees(locator, text, label, timeout = TIMEOUT) {
	const ok = await locator
		.filter({ hasText: text })
		.first()
		.waitFor({ timeout })
		.then(
			() => true,
			() => false,
		);
	check(
		label,
		ok,
		ok
			? ''
			: `shows "${await locator
					.first()
					.textContent({ timeout: 500 })
					.catch(() => '-')}"`,
	);
}
const noOverflow = (page) =>
	page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth <= 0);

async function join_(name) {
	const page = await open(name, { width: 390, height: 844 }, true);
	await page.goto(`${BASE_URL}/c/${classCode}`, { waitUntil: 'domcontentloaded' });
	await page.locator('.name-entry__input').fill(name, { timeout: TIMEOUT });
	await page.getByTestId('name-save').click();
	await page.locator('.needs-frame').waitFor({ timeout: TIMEOUT });

	return page;
}

try {
	const teacher = await open('teacher', { width: 1280, height: 800 }, false);
	await signInTeacher(teacher, BASE_URL, teacherUid);
	await teacher.goto(`${BASE_URL}/t/${mainId}`, { waitUntil: 'domcontentloaded' });
	await teacher.getByTestId('needs-bar').waitFor({ timeout: TIMEOUT });
	check(
		'the teacher sees nine circles',
		(await teacher.locator('.needs-steps__circle').count()) === 9,
	);

	// ---- step 1: the class comes in
	const [noa, avi] = await Promise.all([join_('נועה'), join_('אבי')]);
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

	// ---- step 5: a late phone
	await sees(stepOnPhone(noa), 'צרכים', 'the clock takes the class to step 5', 40_000);
	const late = await join_('מאיה');
	await sees(stepOnPhone(late), 'צרכים', 'a late phone lands on step 5');
	await late.locator('.needs-clock__digits').waitFor({ timeout: TIMEOUT });
	const [a, b] = (await Promise.all([digitsOf(late), digitsOf(noa)])).map(secondsOf);
	check('with the time everyone has', Math.abs(a - b) <= CLOCK_TOLERANCE_S, `${a} / ${b}`);
	await Promise.all([shot(teacher, '5-teacher'), shot(late, '5-phone')]);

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
	check('no page errors', errors.length === 0, errors.join(' | '));
} catch (error) {
	check('the run reached its end', false, error instanceof Error ? error.message : String(error));
} finally {
	await browser.close();
}
console.info(failures === 0 ? '\nAll passed' : `\n${failures} failed`);
process.exit(failures === 0 ? 0 : 1);
