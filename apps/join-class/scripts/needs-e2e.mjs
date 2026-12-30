// Shared by the needs game's browser tests: a seeded game on the emulators, a browser, and the
// few things every scenario does. Needs Emulators with the functions built (auth, firestore,
// functions), the app on JOIN_CLASS_URL with the matching VITE_EMULATOR_*_PORT, and
// E2E_AUTH_PORT / E2E_FIRESTORE_PORT. E2E_CHANNEL=chrome uses the installed Google Chrome.
// Every script takes --shots=<folder>.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { BASE_URL, PROJECT_ID } from './e2e-env.mjs';
import { signInTeacher } from './e2e-auth.mjs';

export const TIMEOUT = 10_000;
const PHONE = { width: 390, height: 844 };
const QUESTION = 'איך נחלק את המגרש בהפסקות?';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..', '..');

const run = (cwd, args) =>
	execFileSync('npx', ['tsx', ...args], { cwd, env: process.env, stdio: 'pipe' });

/**
 * A game whose parts take `seconds`, with `students` who joined without a phone. `extra` plans
 * investigation questions: `{ settings, questions }` (seedGame.ts).
 */
export async function openNeedsE2e({ seconds, students = 0, extra = {} }) {
	run(root, ['apps/join-class/scripts/seed-classroom.ts', '--step=0', `--students=${students}`]);
	const {
		mainId,
		classCode,
		teacher: { uid: teacherUid },
	} = JSON.parse(readFileSync(join(here, '.seed-output.json'), 'utf8'));
	console.info(`game ${mainId}, code ${classCode}, teacher ${teacherUid}`);
	run(join(root, 'functions'), [
		'scripts/needsGame/seedGame.ts',
		mainId,
		JSON.stringify(seconds),
		QUESTION,
		JSON.stringify(extra),
	]);
	const { getApps, initializeApp } = await import('firebase-admin/app');
	const { getFirestore } = await import('firebase-admin/firestore');
	const db = getFirestore(getApps()[0] ?? initializeApp({ projectId: PROJECT_ID }));

	const channel = process.env.E2E_CHANNEL;
	// E2E_HEADED=1: windows to watch, with sound (walk-needs-game.mjs).
	const headed = process.env.E2E_HEADED === '1';
	const browser = await chromium.launch({
		...(channel ? { channel } : {}),
		headless: !headed,
		args: headed
			? ['--autoplay-policy=no-user-gesture-required', '--disable-features=Translate']
			: [],
	});
	const shots = process.argv.find((arg) => arg.startsWith('--shots='))?.split('=')[1];
	if (shots) mkdirSync(shots, { recursive: true });
	const errors = [];
	let failures = 0;

	function check(label, ok, detail = '') {
		console.info(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`);
		if (!ok) failures += 1;
	}

	async function open(name, viewport, mobile, colorScheme = 'light') {
		const context = await browser.newContext({
			viewport,
			locale: 'he-IL',
			isMobile: mobile,
			hasTouch: mobile,
			colorScheme,
		});
		const page = await context.newPage();
		page.setDefaultTimeout(TIMEOUT);
		page.on('pageerror', (error) => errors.push(`${name}: ${error.message}`));

		return page;
	}

	return {
		mainId,
		classCode,
		db,
		check,
		readGame: async () => (await db.doc(`classNeedsGames/${mainId}`).get()).data(),

		/** `returning`: the name is taken, and the student says that it is theirs. */
		async joinPhone(name, { returning = false } = {}) {
			const page = await open(name, PHONE, true);
			await page.goto(`${BASE_URL}/c/${classCode}`, { waitUntil: 'domcontentloaded' });
			await page.locator('.name-entry__input').fill(name, { timeout: TIMEOUT });
			await page.getByTestId('name-save').click();
			if (returning) {
				await page.getByTestId('return-yes').click();
				await page.getByTestId('return-waiting').waitFor({ timeout: TIMEOUT });

				return page;
			}
			await page.locator('.needs-frame').waitFor({ timeout: TIMEOUT });

			return page;
		},

		/** `colorScheme: 'dark'` is the teacher's screen in a dark room. */
		async openTeacher(viewport = { width: 1280, height: 800 }, colorScheme = 'light') {
			const page = await open('teacher', viewport, false, colorScheme);
			await signInTeacher(page, BASE_URL, teacherUid);
			await page.goto(`${BASE_URL}/t/${mainId}`, { waitUntil: 'domcontentloaded' });
			await page.getByTestId('needs-bar').waitFor({ timeout: TIMEOUT });

			return page;
		},

		async shot(page, name) {
			if (shots) await page.screenshot({ path: join(shots, `${name}.png`) });
		},

		/** Passes when an element of `locator` shows `text` in time. */
		async sees(locator, text, label, timeout = TIMEOUT) {
			const shown = locator.filter({ hasText: text }).first();
			const ok = await shown.waitFor({ timeout }).then(
				() => true,
				() => false,
			);
			const found = ok
				? ''
				: `shows "${await locator
						.first()
						.textContent({ timeout: 500 })
						.catch(() => '-')}"`;
			check(label, ok, found);
		},

		/** Runs the scenario to its end, then says how it went and leaves. */
		async play(scenario) {
			try {
				await scenario();
				check('no page errors', errors.length === 0, errors.join(' | '));
			} catch (error) {
				check(
					'the run reached its end',
					false,
					error instanceof Error ? error.message : `${error}`,
				);
			} finally {
				// Chrome sometimes does not answer; the run has said what it had to say.
				await Promise.race([browser.close(), new Promise((done) => setTimeout(done, 5_000))]);
			}
			console.info(failures === 0 ? '\nAll passed' : `\n${failures} failed`);
			process.exit(failures === 0 ? 0 : 1);
		},
	};
}

export const noOverflow = (page) =>
	page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth <= 0);
