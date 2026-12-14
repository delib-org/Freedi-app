// Live demo of the impact estimate: a fresh lesson with five students at one
// table, ready to write at Proposals, the feature on with the cost-of-living
// pack, and a real Chrome window for each student plus one for the teacher.
// Run it through demo-impact-estimate.sh, which sets the emulator ports.
//
// Each window is its own Chrome (own --user-data-dir under PROFILES_DIR, never
// the saved ~/.class-students). Students do not type a code or a name here: the
// script signs each window in as a seeded student with a custom token, through
// Chrome's remote debugging port, exactly as the e2e scripts do in their own
// browsers. The teacher window is signed in the same way.
//
//   node scripts/demo-impact-estimate.mjs                 seed + open the windows
//   node scripts/demo-impact-estimate.mjs --no-windows    seed and print only
//   node scripts/demo-impact-estimate.mjs --close         close the demo's windows, delete its profiles
//   node scripts/demo-impact-estimate.mjs --verify        a dry run: open the windows, check every student
//                                                         is seated, send one proposal, wait for its line
//                                                         (ONE real model call), then close everything
//   --students=5   --classmates (the class sees the estimates while rating)
//   --background   open the windows behind the app in front
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { chromium } from '@playwright/test';

import { BASE_URL, FIRESTORE_PORT, FUNCTIONS_PORT } from './e2e-env.mjs';
import {
	COST_OF_LIVING_PACK,
	QUESTION,
	seedWritingLesson,
	signInAs,
	studentPath,
	teacherPath,
	until,
} from './lib/impactEstimateKit.mjs';

const PROFILES_DIR = process.env.DEMO_PROFILES_DIR ?? join(homedir(), '.class-students-impact-demo');
const CHROME = 'Google Chrome';
// Chrome does not make a window narrower than about 500 px.
const STUDENT_WINDOW = { width: 500, height: 860 };
const TEACHER_WINDOW = { width: 1280, height: 900 };
const FALLBACK_SCREEN_WIDTH = 1440;
const MENU_BAR = 30;

const VERIFY_TEXT = 'לקנות מוצרים לא ממותגים';
const LINE_TIMEOUT = 90000;

const flag = (name) => process.argv.includes(`--${name}`);
const numArg = (name, fallback) => {
	const raw = process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1];

	return raw && Number.isFinite(Number(raw)) ? Number(raw) : fallback;
};

/** Close every Chrome this demo started (they are the only ones on these profiles) and forget them. */
function closeWindows() {
	const pattern = `user-data-dir=${PROFILES_DIR}/`;
	const running = () => {
		try {
			return execFileSync('pgrep', ['-f', pattern], { encoding: 'utf8' }).trim() !== '';
		} catch {
			return false;
		}
	};
	try {
		execFileSync('pkill', ['-f', pattern], { stdio: 'ignore' });
	} catch {
		// nothing was running
	}
	// A closing Chrome still writes to its profile: wait for it before deleting the folder.
	for (let i = 0; i < 50 && running(); i++) execFileSync('sleep', ['0.2']);
	rmSync(PROFILES_DIR, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}

function screenWidth() {
	if (process.env.DEMO_SCREEN_WIDTH) return Number(process.env.DEMO_SCREEN_WIDTH);
	try {
		// "left, top, right, bottom" of the desktop: `right` is the main display's width.
		const bounds = execFileSync(
			'osascript',
			['-e', 'tell application "Finder" to get bounds of window of desktop'],
			{ encoding: 'utf8' },
		);
		const right = Number(bounds.split(',')[2]);

		return right > 0 ? right : FALLBACK_SCREEN_WIDTH;
	} catch {
		return FALLBACK_SCREEN_WIDTH;
	}
}

function freePort() {
	return new Promise((resolve, reject) => {
		const server = createServer();
		server.on('error', reject);
		server.listen(0, '127.0.0.1', () => {
			const { port } = server.address();
			server.close(() => resolve(port));
		});
	});
}

/** One Chrome window with its own profile; resolves with the page once it is signed in at `path`. */
async function openWindow({ profile, uid, path, size, position }) {
	const port = await freePort();
	spawn(
		'open',
		[
			// The dry run stays in the background: it must not take the keyboard from whoever is working.
			flag('verify') || flag('background') ? '-gna' : '-na',
			CHROME,
			'--args',
			`--user-data-dir=${join(PROFILES_DIR, profile)}`,
			`--remote-debugging-port=${port}`,
			'--no-first-run',
			'--no-default-browser-check',
			`--window-size=${size.width},${size.height}`,
			`--window-position=${position.x},${position.y}`,
			'about:blank',
		],
		{ stdio: 'ignore', detached: true },
	).unref();
	const endpoint = `http://127.0.0.1:${port}`;
	await until(async () => (await fetch(`${endpoint}/json/version`)).ok, `Chrome of ${profile}`, 30000);
	const browser = await chromium.connectOverCDP(endpoint);
	const context = browser.contexts()[0];
	const page = context.pages()[0] ?? (await context.newPage());
	await signInAs(page, uid, path);

	return { browser, page };
}

/** The dry run: every student is seated at the write step, and one sent proposal gets its line. */
async function verify(opened, lesson) {
	const shots = process.env.E2E_SHOTS;
	const [teacher, ...phones] = opened;
	for (let i = 0; i < phones.length; i++) {
		await phones[i].page.locator('[data-testid=pen-claim]').first().waitFor({ timeout: 30000 });
		console.info(`  verify: ${lesson.students[i].name} is seated and may take the pen`);
	}
	const { page } = phones[0];
	await page.locator('[data-testid=pen-claim]').first().click();
	await page.locator('[data-testid=proposal-box]').fill(VERIFY_TEXT);
	const sentAt = Date.now();
	await page.locator('[data-testid=proposal-send]').click();
	const line = page.locator('[data-testid=estimate-line]');
	await line.waitFor({ timeout: LINE_TIMEOUT });
	const seconds = ((Date.now() - sentAt) / 1000).toFixed(1);
	console.info(`  verify: the line arrived after ${seconds} s: ${(await line.innerText()).replace(/\s+/g, ' ')}`);
	await teacher.page.locator('[data-testid=estimate-line]').waitFor({ timeout: 30000 });
	console.info('  verify: the teacher console shows the line too');
	if (shots) {
		await page.screenshot({ path: join(shots, 'demo-student-1-line.png') });
		await phones[1].page.screenshot({ path: join(shots, 'demo-student-2-seated.png') });
		await teacher.page.screenshot({ path: join(shots, 'demo-teacher-console.png') });
	}
	console.info('  verify: OK. Closing the windows and removing the profiles.');
}

async function main() {
	if (flag('close')) {
		closeWindows();
		console.info(`Closed the demo windows and removed ${PROFILES_DIR}`);

		return;
	}
	if (!(await fetch(BASE_URL).then((r) => r.ok, () => false))) {
		throw new Error(`Nothing answers on ${BASE_URL}: start the Class dev server first (see the .sh)`);
	}
	const students = numArg('students', 5);
	const mainId = `ie-demo-${new Date().toTimeString().slice(0, 8).replaceAll(':', '')}`;
	const lesson = await seedWritingLesson({
		mainId,
		students,
		estimate: { enabled: true, packId: COST_OF_LIVING_PACK, showToClassmates: flag('classmates') },
	});
	const teacherUrl = `${BASE_URL}${teacherPath(mainId)}`;
	const studentUrl = `${BASE_URL}${studentPath(mainId)}`;
	console.info(`
Impact estimate demo (emulators: firestore ${FIRESTORE_PORT}, functions ${FUNCTIONS_PORT})
  Lesson        ${mainId}   "${QUESTION}"
  Step          Proposals, table 1 is at "write": the first tap is "אני רוצה לכתוב"
  Students      ${lesson.students.map((s) => s.name).join(', ')}  (one table)
  Feature       on, pack ${COST_OF_LIVING_PACK}, classmates see it: ${flag('classmates') ? 'yes' : 'no (the teacher can turn it on: עוד > הגדרות השיעור > הערכת השפעה)'}
  Teacher       ${teacherUrl}?view=texts
                signed in by this script as ${lesson.teacher.uid} (a custom token on the Auth emulator;
                the app's Google button would create a different account, not this lesson's teacher)
  Students      ${studentUrl}   class code ${lesson.classCode}
                each window below is already signed in as one seeded student, seated at table 1
                (a browser that opens the link or the code by itself joins as a NEW student with no table)
  Try           "לקנות מוצרים לא ממותגים" (model)   "לבטל את המע״מ על מזון" (hypothesis)
`);
	if (flag('no-windows')) return;

	mkdirSync(PROFILES_DIR, { recursive: true });
	const width = screenWidth();
	const step = Math.max(120, Math.floor((width - STUDENT_WINDOW.width) / Math.max(1, students - 1)));
	const opened = [];
	// The teacher first, so the students' windows sit in front of it.
	opened.push(
		await openWindow({
			profile: 'teacher',
			uid: lesson.teacher.uid,
			path: `${teacherPath(mainId)}?view=texts`,
			size: TEACHER_WINDOW,
			position: { x: Math.max(0, Math.floor((width - TEACHER_WINDOW.width) / 2)), y: MENU_BAR + 60 },
		}),
	);
	console.info('  window: teacher console');
	for (let i = 0; i < lesson.students.length; i++) {
		const student = lesson.students[i];
		opened.push(
			await openWindow({
				profile: `student-${i + 1}`,
				uid: student.uid,
				path: studentPath(mainId),
				size: STUDENT_WINDOW,
				position: { x: Math.min(i * step, Math.max(0, width - STUDENT_WINDOW.width)), y: MENU_BAR },
			}),
		);
		console.info(`  window: ${student.name}`);
	}
	if (flag('verify')) {
		try {
			await verify(opened, lesson);
		} finally {
			for (const { browser } of opened) await browser.close().catch(() => undefined);
			closeWindows();
		}

		return;
	}
	// Let go of the windows: they stay open, and nothing drives them but the people in front of them.
	for (const { browser } of opened) await browser.close();
	console.info(`
Windows are open. When done:  bash apps/join-class/scripts/demo-impact-estimate.sh --close
(profiles: ${PROFILES_DIR}${existsSync(join(homedir(), '.class-students')) ? '; ~/.class-students is untouched' : ''})`);
}

main().then(
	() => process.exit(0),
	(error) => {
		console.error(`demo-impact-estimate: ${error.message}`);
		process.exit(1);
	},
);
