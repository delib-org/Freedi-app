// Screenshots of the teacher's screens at phone and desktop size, for before/after reviews.
//
//   JOIN_CLASS_URL=http://localhost:3047 npm run solo -- node apps/join-class/scripts/shots-teacher-home.mjs \
//     <out-dir> <prefix> [--uid=teacher-ux] [--lang=he]
//
// Saves <prefix>-<screen>-<width>.png for: the home, the home with the archive open, a class
// (not with --before: the screen is new), a plan, a lesson console (the live one). Reports any sideways overflow.
import { chromium } from '@playwright/test';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { BASE_URL as BASE, PROJECT_ID } from './e2e-env.mjs';
import { signInTeacher } from './e2e-auth.mjs';

const [outDir, prefix] = process.argv.slice(2);
const arg = (name, fallback) =>
	process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] ?? fallback;
const uid = arg('uid', 'teacher-ux');
const lang = arg('lang', 'he');
const db = getFirestore(getApps()[0] ?? initializeApp({ projectId: PROJECT_ID }));

const SIZES = [
	{ width: 375, height: 812, isMobile: true, hasTouch: true },
	{ width: 1280, height: 900, isMobile: false, hasTouch: false },
];

async function liveLessonId() {
	const snap = await db.collection('statements').where('creatorId', '==', uid).get();
	const live = snap.docs.find((d) => {
		const plan = d.data().statementSettings?.lessonPlan;

		return plan && (plan.status ?? 'live') === 'live' && (plan.stepIndex ?? 0) > 0;
	});

	return live?.id;
}

async function overflow(page) {
	return page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
}

async function shoot(page, name, width) {
	await page.waitForTimeout(900);
	const over = await overflow(page);
	if (over > 0) console.info(`OVERFLOW ${name}@${width}: ${over}px`);
	await page.screenshot({ path: `${outDir}/${prefix}-${name}-${width}.png`, fullPage: true });
}

const browser = await chromium.launch({ channel: 'chrome' });
const lessonId = await liveLessonId();
for (const size of SIZES) {
	const context = await browser.newContext({
		viewport: { width: size.width, height: size.height },
		isMobile: size.isMobile,
		hasTouch: size.hasTouch,
		locale: lang === 'he' ? 'he-IL' : 'en-US',
	});
	await context.addInitScript((l) => localStorage.setItem('freedi_joinclass_lang', l), lang);
	const page = await context.newPage();
	page.on('pageerror', (e) => console.info(`pageerror: ${e.message}`));
	await signInTeacher(page, BASE, uid);
	await page.goto(`${BASE}/t`, { waitUntil: 'domcontentloaded' });
	await page.waitForSelector('main', { timeout: 20000 });
	await page.waitForTimeout(2500);
	await shoot(page, 'home', size.width);
	const removed = page.locator('[data-testid="removed"] summary, [data-testid="archive"] summary').first();
	if ((await removed.count()) > 0) {
		await removed.click();
		await shoot(page, 'home-removed', size.width);
	}
	if (!process.argv.includes('--before')) {
		await page.goto(`${BASE}/t/classes/${uid}-c92`, { waitUntil: 'domcontentloaded' });
		await page.waitForTimeout(2500);
		await shoot(page, 'class', size.width);
	}
	await page.goto(`${BASE}/t/plans/${uid}-p1`, { waitUntil: 'domcontentloaded' });
	await page.waitForTimeout(2500);
	await shoot(page, 'plan', size.width);
	if (lessonId) {
		await page.goto(`${BASE}/t/${lessonId}`, { waitUntil: 'domcontentloaded' });
		await page.waitForTimeout(3500);
		await page.screenshot({ path: `${outDir}/${prefix}-console-${size.width}.png` });
	}
	await context.close();
}
await browser.close();
