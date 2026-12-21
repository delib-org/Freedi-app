// Planning a needs game from nothing, end to end, on the emulators (docs/ia/join-class-game-planning.md):
// auth + firestore + functions (classStartLesson) + the app on JOIN_CLASS_URL. Run from apps/join-class:
//
//   VITE_EMULATOR_AUTH_PORT=<auth> VITE_EMULATOR_FIRESTORE_PORT=<firestore> \
//     VITE_EMULATOR_FUNCTIONS_PORT=<functions> VITE_EMULATOR_DATABASE_PORT=<rtdb> \
//     npx vite --port 3047 --strictPort
//   JOIN_CLASS_URL=http://localhost:3047 E2E_AUTH_PORT=<auth> E2E_FIRESTORE_PORT=<firestore> \
//     E2E_FUNCTIONS_PORT=<functions> E2E_CHANNEL=chrome node scripts/e2e-needs-plan.mjs --shots=<folder>
//
// Flow, as a teacher on a laptop and then a phone:
//   1. the home has two doors; "תכנון משחק" opens /t/plans
//   2. "משחק חדש": the kind choice (needs preselected), a name, "יאללה, מתכננים"
//   3. the editor shows the needs parts; the state line says what is missing, with links
//   4. the start form of the unready plan refuses, and links back to what is missing
//   5. fill question, video, side question and both claims: "מוכן לשחק"
//   6. rules and steps: change a step, the total and the fit line follow; the doc keeps it
//   7. "שמירה וסיום" returns to /t/plans, where the row says "מוכן לשחק"
//   8. start with a class: the teacher's game screen opens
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

let failures = 0;
function check(label, ok, detail = '') {
	console.info(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`);
	if (!ok) failures += 1;
}

const teacherUid = `teacher-plan-${Date.now()}`;
const channel = process.env.E2E_CHANNEL;
const browser = await chromium.launch(channel ? { channel } : {});
const errors = [];

async function openPage(viewport, mobile) {
	const context = await browser.newContext({
		viewport,
		locale: 'he-IL',
		isMobile: mobile,
		hasTouch: mobile,
	});
	const page = await context.newPage();
	page.setDefaultTimeout(TIMEOUT);
	page.on('pageerror', (error) => errors.push(error.message));
	await signInTeacher(page, BASE, teacherUid);

	return page;
}

const shot = async (page, name, fullPage = true) => {
	if (shots) await page.screenshot({ path: join(shots, `${name}.png`), fullPage });
};
const noOverflow = (page) =>
	page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth <= 0);
const gameOf = async (planId) => {
	const snap = await db.collection(`classPlans/${planId}/games`).get();

	return snap.docs[0]?.data();
};
const text = (page, selector) => page.locator(selector).first().innerText();

async function fillField(page, locator, value) {
	await locator.fill(value);
	await locator.blur();
}

async function plan(viewport, mobile, tag) {
	const page = await openPage(viewport, mobile);
	const title = `משחק צרכים ${tag} ${Date.now()}`;

	// 1. the two doors
	await page.goto(`${BASE}/t`, { waitUntil: 'domcontentloaded' });
	await page.locator('.teacher-doors').waitFor();
	const doors = await page.locator('.teacher-doors__link').allInnerTexts();
	check(
		`${tag}: home has two doors, games and planning`,
		doors.length === 2 && doors.some((d) => d.includes('תכנון משחק')),
		doors.join(' | '),
	);
	await shot(page, `${tag}-1-home`);
	await page.locator('.teacher-doors__link', { hasText: 'תכנון משחק' }).click();
	await page.waitForURL(/\/t\/plans$/);
	if (tag === 'w1280') {
		await page.locator('.plan-create').waitFor();
		check(`${tag}: planning opens on the creation step when there are no plans`, true);
	} else {
		await shot(page, `${tag}-2-plans-list`);
		await page.locator('[data-action="new-plan"]').click();
		await page.locator('.plan-create').waitFor();
	}
	await shot(page, `${tag}-2-create`);

	// 2. kind choice and name
	const kinds = await page.locator('.plan-kind').allInnerTexts();
	check(
		`${tag}: two kinds, the needs game first and chosen`,
		kinds.length === 2 &&
			kinds[0].includes('צרכים מהתלמידים') &&
			(await page.locator('.plan-kind--chosen').count()) === 1,
	);
	await page.fill('#teacher-new-title', title);
	await page.getByRole('button', { name: 'יאללה, מתכננים' }).click();
	await page.waitForURL(/\/t\/plans\/[^/]+\/games\/[^/]+$/);
	const [, , , planId, , gameId] = new URL(page.url()).pathname.split('/');
	const created = await gameOf(planId);
	check(
		`${tag}: the game is a needs game with nine step rows`,
		created?.snapshot?.settings?.classGameKind === 'needs' && created.snapshot.steps?.length === 9,
	);

	// 3. the editor and the state line
	await page.locator('.plan-state').waitFor();
	const state = await text(page, '.plan-state');
	check(
		`${tag}: state line counts what is missing`,
		state.includes('נשארו 5 צעדים'),
		state.replace(/\n/g, ' / '),
	);
	const parts = await page.locator('.plan-part__title').allInnerTexts();
	check(
		`${tag}: parts are numbered and the needs ones are there`,
		parts.some((p) => p.includes('כללי המשחק')) &&
			parts.some((p) => p.includes('השלבים והזמן')) &&
			!parts.some((p) => p.includes('שולחנות')),
		parts.join(' | '),
	);
	await shot(page, `${tag}-3-editor-missing`);

	// 4. start refused
	await page.locator('[data-action="new-lesson"]').click();
	await page.locator('[data-testid="start-refused"]').waitFor();
	const refusedLinks = await page
		.locator('[data-testid="start-refused"] .plan-state__link')
		.allInnerTexts();
	check(
		`${tag}: the start form refuses and names what is missing`,
		refusedLinks.length === 5,
		refusedLinks.join(' | '),
	);
	await shot(page, `${tag}-4-start-refused`);
	await page.locator('[data-testid="start-refused"] .plan-state__link').first().click();

	// 5. fill what is missing
	await page.locator('.plan-card__text--challenge').fill('איך נחלק את המגרש בהפסקות?');
	await page.locator('.plan-card__text--challenge').blur();
	await page.locator('.plan-videos .plan__add').click();
	const videoUrl = page.locator('.intro-video__url').first();
	await videoUrl.waitFor();
	await fillField(page, videoUrl, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ');
	await fillField(page, page.getByLabel('השאלה מעל הבחירה בצד'), 'מה חשוב יותר במגרש?');
	await fillField(page, page.locator('.plan-details__claim').nth(0), 'כדורגל לכולם');
	await fillField(page, page.locator('.plan-details__claim').nth(1), 'פינות שקטות');
	await page.waitForFunction(
		() => document.querySelector('.plan-state')?.getAttribute('data-ready') === 'true',
	);
	check(
		`${tag}: all filled: the plan says it is ready to play`,
		(await text(page, '.plan-state')).includes('מוכן לשחק'),
	);
	await shot(page, `${tag}-5-editor-ready`);

	// 6. rules and steps
	await page.selectOption('[data-testid="rules-group-size"]', '4');
	const before = await text(page, '[data-testid="plan-total"]');
	await page.locator('[data-step="opening"] summary').click();
	await shot(page, `${tag}-6-steps-open`);
	const lengthSelect = page.locator('#step-length-opening');
	await lengthSelect.selectOption('480');
	await page.waitForFunction(
		(was) => document.querySelector('[data-testid="plan-total"]')?.textContent !== was,
		before,
	);
	const after = await text(page, '[data-testid="plan-total"]');
	check(
		`${tag}: a longer step moves the total and the fit line`,
		after !== before && /דקות/.test(after),
		`${before.replace(/\n/g, ' ')} -> ${after.replace(/\n/g, ' ')}`,
	);
	await page.waitForTimeout(1500);
	const saved = await gameOf(planId);
	check(
		`${tag}: the doc keeps the group size, the step and the claims`,
		saved.snapshot.settings.tableSize === 4 &&
			saved.snapshot.steps.find((s) => s.key === 'opening')?.seconds === 480 &&
			saved.snapshot.sideClaims?.a === 'כדורגל לכולם',
	);
	await lengthSelect.selectOption('240');
	check(`${tag}: no horizontal overflow`, await noOverflow(page));

	// 7. save and finish
	await page.waitForTimeout(1000);
	await page.locator('[data-action="finish-plan"]').click();
	await page.waitForURL(/\/t\/plans$/);
	const row = page.locator('[data-plan]').filter({ hasText: title }).first();
	await row.waitFor();
	await page
		.waitForFunction(
			(name) =>
				[...document.querySelectorAll('[data-plan]')]
					.find((r) => r.textContent.includes(name))
					?.textContent.includes('מוכן לשחק'),
			title,
		)
		.catch(() => undefined);
	check(
		`${tag}: the plan row says "מוכן לשחק" with its minutes`,
		(await row.innerText()).includes('מוכן לשחק') && /דקות/.test(await row.innerText()),
		(await row.innerText()).replace(/\n/g, ' / '),
	);
	await shot(page, `${tag}-7-plans-home`);

	return { page, planId, gameId, title };
}

async function startAndReach({ page, planId, gameId, title }, tag) {
	await page.goto(`${BASE}/t/plans/${planId}/games/${gameId}`, { waitUntil: 'domcontentloaded' });
	await page.locator('[data-action="new-lesson"]').click();
	await page.locator('#class-form-class').fill('ט׳3');
	await shot(page, `${tag}-8-start-form`);
	await page.locator('.class-form [data-action="start-lesson"]').click();
	await page.waitForURL(
		(u) => /^\/t\/[^/]+$/.test(u.pathname) && !u.pathname.startsWith('/t/plans'),
		{ timeout: TIMEOUT * 2 },
	);
	const lessonId = new URL(page.url()).pathname.split('/')[2];
	const lesson = (await db.doc(`statements/${lessonId}`).get()).data();
	check(
		`${tag}: the started game is a needs game of this plan`,
		lesson?.statementSettings?.classGameKind === 'needs' &&
			lesson.statementSettings.classLesson?.planId === planId,
	);
	await page.locator('[data-testid="needs-bar"]').waitFor({ timeout: TIMEOUT * 2 });
	check(`${tag}: the teacher's game screen opened`, true);
	await shot(page, `${tag}-9-game`);
	await page.goto(`${BASE}/t`, { waitUntil: 'domcontentloaded' });
	await page.locator('.teacher-doors').waitFor();
	await shot(page, `${tag}-10-home-with-game`);
}

try {
	const laptop = await plan({ width: 1280, height: 800 }, false, 'w1280');
	await startAndReach(laptop, 'w1280');
	const phone = await plan({ width: 390, height: 844 }, true, 'w390');
	check('w390: no horizontal overflow on the plans home', await noOverflow(phone.page));
	check('no page errors', errors.length === 0, errors.join(' | '));
} catch (error) {
	check('the run reached its end', false, error instanceof Error ? error.message : `${error}`);
} finally {
	await browser.close();
}
console.info(failures === 0 ? '\nAll passed' : `\n${failures} failed`);
process.exit(failures === 0 ? 0 : 1);
