// One teacher screen (the home by default), at phone and desktop size, in light and dark, for before/after reviews.
//
//   JOIN_CLASS_URL=http://localhost:3017 FIRESTORE_EMULATOR_HOST=... FIREBASE_AUTH_EMULATOR_HOST=... \
//     node apps/join-class/scripts/shots-teacher-home-modes.mjs <out-dir> <prefix> --uid=<uid> [--lang=he] [--path=/t/plans/<id> --name=plan]
//
// Saves <prefix>-<name>-<width>-<light|dark>.png and reports sideways overflow.
import { chromium } from '@playwright/test';
import { BASE_URL as BASE } from './e2e-env.mjs';
import { signInTeacher } from './e2e-auth.mjs';

const [outDir, prefix] = process.argv.slice(2);
const arg = (name, fallback) =>
	process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] ?? fallback;
const uid = arg('uid', 'teacher-demo');
const lang = arg('lang', 'he');
const path = arg('path', '/t');
const name = arg('name', 'home');

const SIZES = [
	{ width: 375, height: 812, isMobile: true, hasTouch: true },
	{ width: 1280, height: 900, isMobile: false, hasTouch: false },
];

const browser = await chromium.launch({ channel: 'chrome' });
for (const size of SIZES) {
	for (const scheme of ['light', 'dark']) {
		const context = await browser.newContext({
			viewport: { width: size.width, height: size.height },
			isMobile: size.isMobile,
			hasTouch: size.hasTouch,
			colorScheme: scheme,
			locale: lang === 'he' ? 'he-IL' : 'en-US',
		});
		await context.addInitScript((l) => localStorage.setItem('freedi_joinclass_lang', l), lang);
		const page = await context.newPage();
		page.on('pageerror', (e) => console.info(`pageerror: ${e.message}`));
		await signInTeacher(page, BASE, uid);
		await page.goto(`${BASE}${path}`, { waitUntil: 'domcontentloaded' });
		await page.waitForSelector('main', { timeout: 20000 });
		await page.waitForTimeout(3000);
		const over = await page.evaluate(
			() => document.documentElement.scrollWidth - window.innerWidth,
		);
		if (over > 0) console.info(`OVERFLOW ${name}@${size.width} ${scheme}: ${over}px`);
		await page.screenshot({
			path: `${outDir}/${prefix}-${name}-${size.width}-${scheme}.png`,
			fullPage: true,
		});
		await context.close();
	}
}
await browser.close();
