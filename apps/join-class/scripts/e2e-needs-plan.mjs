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
//   3. the editor: five steps, the preview beside them, what is missing named on its step
//   4. the plan's address is its editor; "משחקים" refuses to start it and links to the missing field
//   5. fill the question, the sides and the video step by step; the preview follows the typing
//   5b. the investigation questions: optional at 0 rounds; with rounds, a question or the students'
//      own is required; the place, the times and the preview follow; back to 0 the plan is as before
//   6. times: the speaking time is one setting for steps 5 and 7, the total follows; the doc keeps it
//   7. "שמירה וסיום" returns to /t/plans, where the card says "מוכן לשחק" and opens the editor
//   8. the end of the editor leads to "משחקים" with the class form open; the game screen opens
//   9. planning never leads to that game; "משחקים" and "כל המשחקים" do, and its plan's name edits
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { BASE_URL as BASE, PROJECT_ID } from './e2e-env.mjs';
import { signInTeacher } from './e2e-auth.mjs';

const TIMEOUT = 15_000;
/** The colours fade when the look changes; a screenshot waits for them. */
const COLOURS_MS = 600;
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

/** True when the element says all of it within half a second: what "changes as you type" means here. */
const soonSays = (page, selector, words) =>
	page
		.waitForFunction(
			([where, all]) => {
				const said = document.querySelector(where)?.textContent ?? '';

				return all.every((word) => said.includes(word));
			},
			[selector, words],
			{ timeout: 500 },
		)
		.then(
			() => true,
			() => false,
		);

async function fillField(page, locator, value) {
	await locator.fill(value);
	await locator.blur();
}

/** Step 4: the investigation questions, there and back to a game without them. */
async function planQuestions(page, planId, tag) {
	const tab = page.locator('[data-step-tab="questions"]');
	const rounds = (by) =>
		page.locator(`[data-time="question-rounds"] .stepper__button[data-by="${by}"]`).click();
	const add = async (words) => {
		await page.locator('[data-action="add-question"]').click();
		await fillField(page, page.locator('.plan-card--new input'), words);
		await page.locator('.plan-card--new').waitFor({ state: 'detached' });
	};
	check(
		`${tag}: the questions are optional, one control and no list`,
		(await tab.innerText()).includes('רק אם רוצים') &&
			(await page.locator('.needs-questions').count()) === 0,
	);
	await shot(page, `${tag}-5b-questions-none`);
	await rounds(1);
	await rounds(1);
	await page.locator('.needs-questions').waitFor();
	check(
		`${tag}: students may write their own unless the teacher says no`,
		(await page.locator('#table-settings-own-plan').isChecked()) &&
			!(await tab.innerText()).includes('חסר'),
	);
	await add('מה הופך הפסקה לטובה בשבילכם?');
	await page.locator('#table-settings-own-plan').click();
	await page.locator('[data-testid="questions-too-few"]').waitFor();
	check(`${tag}: too few questions is a gap on the tab`, (await tab.innerText()).includes('חסר'));
	await shot(page, `${tag}-5b-questions-too-few`);
	await add('מי צריך להחליט איך משתמשים במגרש, ולמה דווקא הם?');
	await page.locator('[data-testid="questions-too-few"]').waitFor({ state: 'detached' });
	await page.locator('#table-settings-own-plan').click();
	await page.locator('#needs-questions-place-beforeProposal').check();
	check(
		`${tag}: the phone shows the questions to choose from`,
		await soonSays(page, '.phone-preview', ['בחרו שאלה', 'מה הופך הפסקה', 'שאלה משלנו']),
	);
	await page.evaluate(() => window.scrollTo(0, 0));
	await shot(page, `${tag}-5b-questions`);
	await page.emulateMedia({ colorScheme: 'dark' });
	await page.waitForTimeout(COLOURS_MS);
	await shot(page, `${tag}-5b-questions-dark`);
	check(`${tag}: the questions do not scroll sideways`, await noOverflow(page));

	await page.locator('[data-step-tab="times"]').click();
	await page.locator('[data-step="guiding"]').click();
	const place = await page
		.locator('.time-bar__step')
		.evaluateAll((all) => all.map((b) => b.dataset.step).join());
	check(
		`${tag}: ten steps, the questions before the proposal`,
		place.includes('needsPick,guiding,groupProposal'),
		place,
	);
	const help = await text(page, '[data-time="speak"] .time-setting__help');
	check(`${tag}: the speaking time names both other steps`, /5 ו-8/.test(help), help);
	await shot(page, `${tag}-5b-times-dark`);
	await page.emulateMedia({ colorScheme: 'light' });
	await page.waitForTimeout(COLOURS_MS);
	await shot(page, `${tag}-5b-times`);
	await page.locator('[data-time="ask"] .stepper__button[data-by="1"]').click();
	await page.waitForTimeout(1500);
	const { snapshot } = await gameOf(planId);
	check(
		`${tag}: the doc keeps the rounds, the place, the time and the questions`,
		snapshot.settings.questionRounds === 2 &&
			snapshot.settings.questionsPlace === 'beforeProposal' &&
			snapshot.steps.find(({ key }) => key === 'guiding')?.seconds === 90 &&
			snapshot.questions.filter(({ classRole }) => classRole === 'guiding').length === 2,
	);
	await tab.click();
	await rounds(-1);
	await rounds(-1);
	await page.locator('.needs-questions').waitFor({ state: 'detached' });
	await page.waitForTimeout(1000);
	check(
		`${tag}: back at 0 rounds nothing is deleted`,
		(await gameOf(planId)).snapshot.questions.length === 3,
	);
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
			(await page.locator('.plan-kind-soon input').count()) === 0 &&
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

	// 3. the editor: five steps, one question at a time
	await page.locator('[data-step-card="question"]').waitFor();
	const tabs = await page.locator('.step-tabs__tab').allInnerTexts();
	check(
		`${tag}: five steps, the first one open`,
		tabs.length === 5 && (await page.locator('[data-step-card]').count()) === 1,
		tabs.join(' | ').replace(/\n/g, ' '),
	);
	await shot(page, `${tag}-3-editor-missing`);

	// 4. no page between a plan and its editor; "משחקים" refuses to start what is not ready
	await page.goto(`${BASE}/t/plans/${planId}`, { waitUntil: 'domcontentloaded' });
	await page.waitForURL(new RegExp(`/t/plans/${planId}/games/${gameId}$`));
	await page.locator('[data-step-card]').waitFor();
	check(`${tag}: the plan's address is its editor`, true);
	await page.locator('[data-step-tab="times"]').click();
	check(
		`${tag}: a plan that is not ready ends in more planning, not in a game`,
		(await page.locator('[data-action="continue-plan"]').count()) === 1 &&
			(await page.locator('[data-action="play-plan"]').count()) === 0,
	);
	await page.goto(`${BASE}/t/start/${planId}?game=${gameId}`, { waitUntil: 'domcontentloaded' });
	await page.locator('[data-testid="start-refused"]').waitFor();
	const gaps = page.locator('[data-testid="start-refused"] .plan-state__link');
	const refusedLinks = await gaps.allInnerTexts();
	check(
		`${tag}: the start form refuses and names what is missing`,
		refusedLinks.length === 5,
		refusedLinks.join(' | '),
	);
	await shot(page, `${tag}-4-start-refused`);
	await gaps.nth(2).click();
	await page.locator('#needs-claim-a').waitFor();
	check(
		`${tag}: a missing claim leads to its step and field`,
		(await page.evaluate(() => document.activeElement?.id)) === 'needs-claim-a',
		refusedLinks[2],
	);

	// 5. fill what is missing, step by step
	await page.locator('[data-step-tab="question"]').click();
	if (mobile) await page.locator('.needs-preview__toggle').click();
	const question = page.locator('[data-step-card="question"] textarea');
	await question.pressSequentially('איך נחלק את המגרש בהפסקות?');
	check(
		`${tag}: the preview shows the question while it is typed`,
		await soonSays(page, '.wall-preview', ['איך נחלק את המגרש בהפסקות?']),
	);
	await page.locator('[data-action="step-next"]').click();
	await fillField(page, page.locator('#needs-side-question'), 'מה חשוב יותר במגרש?');
	await fillField(page, page.locator('#needs-claim-a'), 'כדורגל לכולם');
	await fillField(page, page.locator('#needs-claim-b'), 'פינות שקטות');
	check(
		`${tag}: the phone shows both sides`,
		await soonSays(page, '.phone-preview', ['כדורגל לכולם', 'פינות שקטות']),
	);
	await shot(page, `${tag}-5-sides`);
	await page.locator('[data-action="step-next"]').click();
	await page.locator('.needs-videos .plan__add').click();
	const videoUrl = page.locator('.intro-video__url').first();
	await videoUrl.waitFor();
	await fillField(page, videoUrl, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ');
	await page.locator('.step-tabs__tab--done').nth(2).waitFor();
	await shot(page, `${tag}-5-video`);
	await page.locator('[data-action="step-next"]').click();
	await planQuestions(page, planId, tag);
	await page.locator('[data-action="step-next"]').click();
	await page.locator('[data-action="play-plan"]').waitFor();
	check(
		`${tag}: all filled: nothing is left, and the last step offers a class`,
		(await page.locator('[data-testid="plan-left"]').count()) === 0,
	);

	// 6. times and rules
	const total = () => text(page, '[data-testid="plan-total"]');
	const press = (setting, by) =>
		page.locator(`[data-time="${setting}"] .stepper__button[data-by="${by}"]`).click();
	const before = await total();
	await page.locator('[data-step="needs"]').click();
	await press('speak', 1);
	await soonSays(page, '[data-testid="plan-total"]', ['40']);
	const after = await total();
	check(
		`${tag}: a longer speaking time moves the total`,
		after !== before && /דקות/.test(after),
		`${before.replace(/\n/g, ' ')} -> ${after.replace(/\n/g, ' ')}`,
	);
	await shot(page, `${tag}-6-times`);
	// The rating step has three times, each typed on its own; the total follows each.
	await page.locator('[data-step="rate"]').click();
	await page.locator('[data-time="rateAgain"]').waitFor();
	const rateTimes = await page
		.locator('.time-setting[data-time]')
		.evaluateAll((all) => all.map((one) => one.getAttribute('data-time')));
	check(
		`${tag}: the rating step has a time for rating, improving and rating again`,
		rateTimes.slice(0, 3).join() === 'rate,improve,rateAgain',
		rateTimes.join(),
	);
	const beforeRate = await total();
	await press('improve', 1);
	await soonSays(page, '[data-testid="plan-total"]', ['41']);
	check(`${tag}: a longer improving time moves the total`, (await total()) !== beforeRate);
	await shot(page, `${tag}-6-times-rate`);
	await press('improve', -1);
	await page.locator('[data-step="needs"]').click();
	await page.locator('[data-time="speak"]').waitFor();
	await page.locator('[data-action="change-rules"]').click();
	await page.selectOption('#rules-group-size', '4');
	await page.waitForTimeout(1500);
	const { settings, steps, sideClaims } = (await gameOf(planId)).snapshot;
	check(
		`${tag}: the doc keeps the group size, the speaking time and the claims`,
		settings.tableSize === 4 && settings.speakSeconds > 60 && sideClaims?.a === 'כדורגל לכולם',
		`${settings.tableSize}, ${settings.speakSeconds}s, ${steps.length} steps`,
	);
	await press('speak', -1);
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
	await page.locator(`[data-plan="${planId}"] [data-action="plan-open"]`).click();
	await page.waitForURL(new RegExp(`/t/plans/${planId}/games/${gameId}$`));
	check(`${tag}: the card opens the editor`, true);
	await page.locator('[data-step-tab="times"]').click();
	await page.locator('[data-action="play-plan"]').click();
	await page.locator(`[data-start-plan="${planId}"]`).waitFor();
	check(
		`${tag}: the end of planning leads to this plan's start page, with its class form open`,
		new URL(page.url()).pathname === `/t/start/${planId}` &&
			(await text(page, `[data-start-plan="${planId}"]`)).includes(title),
	);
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

	// 9. planning is for planning
	const gameLinks = () =>
		page
			.locator('a[href*="/t/"]')
			.evaluateAll(
				(all, id) => all.filter((a) => a.getAttribute('href').includes(id)).length,
				lessonId,
			);
	await page.goto(`${BASE}/t/plans`, { waitUntil: 'domcontentloaded' });
	const row = page.locator(`[data-plan="${planId}"]`);
	await row.filter({ hasText: 'שוחק פעם אחת' }).waitFor();
	const inPlanning = await gameLinks();
	await page.goto(`${BASE}/t?all=1`, { waitUntil: 'domcontentloaded' });
	await page.locator(`[data-lesson="${lessonId}"]`).waitFor();
	check(
		`${tag}: planning has no way into the game, "כל המשחקים" has`,
		inPlanning === 0 && (await gameLinks()) > 0,
	);
	await page.locator('[data-state-filter="ended"]').click();
	await page.locator('[data-action="clear-filters"]').waitFor();
	check(
		`${tag}: the filter is kept in the address`,
		new URL(page.url()).searchParams.get('state') === 'ended',
	);
	await page.locator('[data-action="clear-filters"]').click();
	await shot(page, `${tag}-11-all-games`);
	await page.locator(`[data-lesson="${lessonId}"] [data-action="plan-of"]`).click();
	await page.waitForURL(new RegExp(`/t/plans/${planId}/games/${gameId}$`));
	check(`${tag}: the plan's name on the game opens its editor`, true);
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
