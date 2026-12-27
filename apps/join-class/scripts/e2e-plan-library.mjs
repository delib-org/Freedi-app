// The games library, end to end, on the emulators (docs/ia/join-class-plan-library.md). Same
// environment as e2e-needs-plan.mjs. Flow: an admin made a ready needs game, an unfinished one and
// an archived one; a new teacher starts a game from the library, copies a plan and edits the copy;
// the admin's plan stays as it was, and cannot be read or changed from the teacher's browser.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { BASE_URL as BASE, PROJECT_ID } from './e2e-env.mjs';
import { signInTeacher } from './e2e-auth.mjs';

const db = getFirestore(getApps()[0] ?? initializeApp({ projectId: PROJECT_ID }));
const shots = process.argv.find((arg) => arg.startsWith('--shots='))?.split('=')[1];
if (shots) mkdirSync(shots, { recursive: true });
const channel = process.env.E2E_CHANNEL;
let failures = 0;
const check = (label, ok, detail = '') => {
	console.info(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`);
	if (!ok) failures += 1;
};

const now = Date.now();
const admin = `admin-${now}`;
const teacher = `teacher-library-${now}`;
const id = (name) => `${name}-${now}`;
const needs = (over = {}) => ({
	questions: [{ key: 'q', text: 'איך משחקים יחד בהפסקה?', classRole: 'challenge', order: 0 }],
	paragraphs: [],
	introVideos: [{ id: 'v', title: '', url: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ' }],
	sideNames: { a: 'כדור', b: 'שקט' },
	sideClaims: { a: 'המגרש לכדור', b: 'המגרש למי שרוצה שקט' },
	settings: { classGameKind: 'needs', sideQuestion: 'למי המגרש?' },
	defaultLanguage: 'he',
	...over,
});
async function seedPlan(name, title, snapshot, over = {}) {
	const base = { planId: id(name), ownerUid: admin, title, createdAt: now, lastUpdate: now };
	await db.doc(`classPlans/${id(name)}`).set({ ...base, ...over });
	await db
		.doc(`classPlans/${id(name)}/games/g-${id(name)}`)
		.set({ ...base, gameId: `g-${id(name)}`, order: 0, snapshot });
}
await db.doc(`usersV2/${admin}`).set({ uid: admin, systemAdmin: true });
await Promise.all([
	seedPlan('ready', 'המגרש בהפסקה', needs()),
	seedPlan('half', 'עוד לא גמור', needs({ questions: [] })),
	seedPlan('gone', 'בארכיון', needs(), { removedAt: now }),
]);

const browser = await chromium.launch(channel ? { channel } : {});
const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, locale: 'he-IL' });
page.setDefaultTimeout(15_000);
const errors = [];
page.on('pageerror', (error) => errors.push(error.message));
const card = (name) => page.locator(`[data-library-plan="${id(name)}"]`);
const shot = async (name) => {
	if (!shots) return;
	await page.waitForTimeout(600);
	await page.screenshot({ path: join(shots, `${name}.png`), fullPage: true });
};
const noOverflow = () =>
	page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth <= 0);

try {
	await signInTeacher(page, BASE, teacher);
	await page.goto(`${BASE}/t`);
	await card('ready').waitFor();
	check('a new teacher sees the ready plan on the home', true);
	check('not the unfinished one', (await card('half').count()) === 0);
	await shot('t-home-new');

	await page.goto(`${BASE}/t/plans`);
	await card('half').waitFor();
	check('planning shows the unfinished one too', await card('ready').isVisible());
	check('it cannot start', (await card('half').locator('[data-action="play-plan"]').count()) === 0);
	check('an archived plan is not in the library', (await card('gone').count()) === 0);
	await shot('t-planning-new');

	const refused = await page.evaluate(async (planId) => {
		const { db: store, doc, getDoc, updateDoc } = await import('/src/lib/firebase.ts');
		const plan = doc(store, 'classPlans', planId);
		const fails = (run) => run.then(() => false).catch((e) => e.code === 'permission-denied');

		return [await fails(getDoc(plan)), await fails(updateDoc(plan, { title: 'x' }))];
	}, id('ready'));
	check("the admin's plan cannot be read or changed directly", refused.every(Boolean), refused);

	await card('ready').locator('[data-action="copy-plan"]').click();
	await page.waitForURL(/\/t\/plans\/[^/]+\/games\//);
	const copyId = page.url().split('/t/plans/')[1].split('/')[0];
	const copy = (await db.doc(`classPlans/${copyId}`).get()).data();
	const copiedGames = await db.collection(`classPlans/${copyId}/games`).get();
	const said = copiedGames.docs[0]?.data().snapshot;
	check('the copy is hers', copy?.ownerUid === teacher && copy.title === 'המגרש בהפסקה');
	check(
		'with everything in it',
		JSON.stringify(said?.sideClaims) === JSON.stringify(needs().sideClaims),
	);
	await page.getByText('המגרש בהפסקה').first().waitFor();
	await shot('t-copy-editor');

	await page.goto(`${BASE}/t`);
	await card('ready').waitFor();
	check(
		'her own plan is on her list',
		(await page.locator(`[data-start-card="${copyId}"]`).count()) === 1,
	);
	await shot('t-home-own');
	await page.setViewportSize({ width: 390, height: 844 });
	check('phone: no sideways overflow', await noOverflow());
	await shot('p-home');
	await page.goto(`${BASE}/t/plans`);
	await card('ready').waitFor();
	check('phone, planning: no sideways overflow', await noOverflow());
	await shot('p-planning');
	await page.setViewportSize({ width: 1280, height: 900 });

	// The start page opened by its address: the library is read there too.
	await page.goto(`${BASE}/t/start/${id('ready')}`);
	await page.locator('[data-start-plan]').waitFor();
	await page.locator('#class-form-class').fill('ח׳1');
	await shot('t-start');
	await page.locator('[data-action="start-lesson"]').click();
	await page.waitForURL((url) => /^\/t\/[^/]+$/.test(url.pathname) && url.pathname !== '/t/plans');
	await page.getByTestId('needs-bar').waitFor();
	const game = (await db.doc(`statements/${page.url().split('/t/')[1]}`).get()).data();
	check('a game started, and it is hers', game?.creatorId === teacher, game?.statement);
	await shot('t-game');
	const kept = (await db.doc(`classPlans/${id('ready')}`).get()).data();
	check("the admin's plan did not change", kept.lastUpdate === now && kept.ownerUid === admin);

	await page.goto(`${BASE}/t`);
	await card('ready').waitFor();
	check('the library says it was played', (await card('ready').innerText()).includes('פעם אחת'));
	check('no page errors', errors.length === 0, errors.join(' | '));
} catch (error) {
	check('the run reached its end', false, error.message);
	await shot('t-stopped');
} finally {
	await browser.close();
}
console.info(failures === 0 ? '\nAll passed' : `\n${failures} failed`);
process.exit(failures === 0 ? 0 : 1);
