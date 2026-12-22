// The classic game ("חקירה והצבעה") through the planning screens, end to end on the emulators:
// planned from the new door, filled, started with a class and opened in its console. It guards
// what teachers use today while a second kind of game is planned on the same screens.
//
//   node scripts/e2e-classic-plan.mjs [--shots=<folder>]   (ports and app: see e2e-needs-plan.mjs)
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { BASE_URL as BASE, PROJECT_ID } from './e2e-env.mjs';
import { signInTeacher } from './e2e-auth.mjs';

const TIMEOUT = 15_000;
const db = getFirestore(getApps()[0] ?? initializeApp({ projectId: PROJECT_ID }));
const shots = process.argv.find((arg) => arg.startsWith('--shots='))?.split('=')[1];
if (shots) mkdirSync(shots, { recursive: true });
const channel = process.env.E2E_CHANNEL;
const browser = await chromium.launch(channel ? { channel } : {});
const teacherUid = `teacher-classic-${Date.now()}`;
const title = `דילמה ${Date.now()}`;
const errors = [];
let failures = 0;

function check(label, ok, detail = '') {
	console.info(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`);
	if (!ok) failures += 1;
}

async function play() {
	const context = await browser.newContext({
		viewport: { width: 1280, height: 800 },
		locale: 'he-IL',
	});
	const page = await context.newPage();
	page.setDefaultTimeout(TIMEOUT);
	page.on('pageerror', (error) => errors.push(error.message));
	const shot = (name) =>
		shots ? page.screenshot({ path: join(shots, `${name}.png`), fullPage: true }) : undefined;
	await signInTeacher(page, BASE, teacherUid);

	// ---- planned
	await page.goto(`${BASE}/t/plans?new=1`, { waitUntil: 'domcontentloaded' });
	await page.locator('.plan-kind', { hasText: 'חקירה והצבעה' }).click();
	await page.fill('#teacher-new-title', title);
	await page.getByRole('button', { name: 'יאללה, מתכננים' }).click();
	await page.waitForURL(/\/t\/plans\/[^/]+\/games\/[^/]+$/);
	const [, , , planId, , gameId] = new URL(page.url()).pathname.split('/');
	const readGame = async () => (await db.doc(`classPlans/${planId}/games/${gameId}`).get()).data();
	check(
		'the game carries no kind, as before',
		(await readGame()).snapshot.settings?.classGameKind === undefined,
	);

	// ---- filled
	const challenge = page.locator('.plan-card__text--challenge');
	await challenge.fill('האם לדווח על בריונות?');
	await challenge.blur();
	await page.locator('.plan__tables .plan__add').click();
	await page.locator('li.plan-card--new .plan-card__text').fill('מי נפגע כאן?');
	await page.locator('.plan__title').click();
	await page.locator('.plan__save').click();
	await page.locator('.plan__save--saved').waitFor();
	check(
		'nothing of the needs game is on the screen',
		(await page
			.locator('.plan-state, .step-tabs, .needs-rules, .time-bar, .phone-preview')
			.count()) === 0,
	);
	const { snapshot } = await readGame();
	const roles = snapshot.questions.map(({ classRole }) => classRole).sort();
	check(
		'both questions are in the game',
		roles.length === 2 && roles.includes('challenge'),
		roles.join(),
	);
	await page.reload({ waitUntil: 'domcontentloaded' });
	await challenge.waitFor();
	check('and there after a reload', (await challenge.inputValue()) === 'האם לדווח על בריונות?');
	await shot('1-editor');

	// ---- started
	await page.locator('[data-action="play-plan"]').click();
	await page.locator(`[data-start-plan="${planId}"] #class-form-class`).waitFor();
	check('the start form opens in "משחקים"', new URL(page.url()).pathname === '/t');
	await page.fill('#class-form-class', 'ט׳2');
	await shot('2-start');
	await page.locator('[data-action="start-lesson"]').click();
	await page.waitForURL((url) => /^\/t\/[^/]+$/.test(url.pathname) && url.pathname !== '/t/plans');
	await page.locator('.console__bar').waitFor();
	const lessonId = new URL(page.url()).pathname.split('/')[2];
	const lesson = (await db.doc(`statements/${lessonId}`).get()).data();
	check(
		'the lesson belongs to the plan and is a classic one',
		lesson.statementSettings.classLesson.planId === planId &&
			lesson.statementSettings.classGameKind === undefined,
	);
	check(
		'no needs game is made with it',
		!(await db.doc(`classNeedsGames/${lessonId}`).get()).exists,
	);
	await shot('3-console');

	// ---- a student comes in
	const phone = await browser.newContext({
		viewport: { width: 390, height: 844 },
		locale: 'he-IL',
	});
	const student = await phone.newPage();
	student.on('pageerror', (error) => errors.push(`student: ${error.message}`));
	await student.goto(`${BASE}/c/${lesson.statementSettings.classCode}`, {
		waitUntil: 'domcontentloaded',
	});
	await student.locator('.name-entry__input').fill('נועה', { timeout: TIMEOUT });
	await student.getByTestId('name-save').click();
	await student.waitForURL(new RegExp(`/m/${lessonId}`), { timeout: TIMEOUT });
	check('a student is in the classic game', (await student.locator('.needs-frame').count()) === 0);

	// ---- back home
	await page.goto(`${BASE}/t`, { waitUntil: 'domcontentloaded' });
	await page
		.locator(`[data-open-now="${lessonId}"], [data-lesson="${lessonId}"]`)
		.first()
		.waitFor();
	check('the home lists the lesson', true);
	await page.goto(`${BASE}/t/plans`, { waitUntil: 'domcontentloaded' });
	await page.locator(`[data-plan="${planId}"]`).waitFor();
	check('and the planning door lists the plan', true);
	await shot('4-plans');

	// ---- a second activity: only then the plan has a page, a list to edit
	await page.locator(`[data-plan="${planId}"] [data-actions-toggle]`).click();
	await page.locator(`[data-plan="${planId}"] [data-action="new-game"]`).click();
	await page.locator('[data-choice="new"]').click();
	await page.fill('#teacher-new-title', 'פעילות שנייה');
	await page.keyboard.press('Enter');
	await page.waitForURL(
		(url) => url.pathname.includes('/games/') && !url.pathname.includes(gameId),
	);
	await page.goto(`${BASE}/t/plans/${planId}`, { waitUntil: 'domcontentloaded' });
	await page.locator('[data-game]').nth(1).waitFor();
	const hrefs = await page
		.locator('main a[href]')
		.evaluateAll((all) => all.map((a) => a.getAttribute('href')));
	check(
		'a plan with two activities lists them to edit, with no way into a game',
		hrefs.length === 4 && hrefs.every((href) => href.includes(`/t/plans/${planId}/games/`)),
		`${hrefs.length} links`,
	);
	await page.locator(`[data-game="${gameId}"] [data-action="edit-plan"]`).click();
	await page.waitForURL(new RegExp(`/games/${gameId}$`));
	await page.locator('.back-bar__link', { hasText: title }).waitFor();
	check('its editor goes back to that list', true);
	check('no page errors', errors.length === 0, errors.join(' | '));
}

await play().catch((error) =>
	check('the run reached its end', false, error instanceof Error ? error.message : `${error}`),
);
// Chrome sometimes does not answer; the run has said what it had to say.
await Promise.race([browser.close(), new Promise((done) => setTimeout(done, 5_000))]);
console.info(failures === 0 ? '\nAll passed' : `\n${failures} failed`);
process.exit(failures === 0 ? 0 : 1);
