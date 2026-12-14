// Shared pieces of the impact-estimate scripts (e2e-impact-estimate.mjs and
// demo-impact-estimate.mjs): seed a lesson that is ready for writing at Proposals,
// turn the feature on, and sign a browser page in as a seeded student or the teacher.
// Emulators only; the ports come from e2e-env.mjs.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

import { BASE_URL, PROJECT_ID } from '../e2e-env.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..', '..', '..');
const PROPOSALS_STEP = 5;

export const QUESTION = 'איך מתמודדים עם יוקר המחיה בישראל?';
export const LESSON_TITLE = 'יוקר המחיה';
export const COST_OF_LIVING_PACK = 'cost-of-living';
export const STUDENT_NAMES = ['נועה', 'יואב', 'תמר', 'עומר', 'מאיה', 'איתי', 'שירה', 'דניאל'];

export function admin() {
	const app = getApps()[0] ?? initializeApp({ projectId: PROJECT_ID });

	return { db: getFirestore(app), auth: getAuth(app) };
}

/** Poll `fn` until it returns something truthy. */
export async function until(fn, label, ms = 20000) {
	const end = Date.now() + ms;
	while (Date.now() < end) {
		try {
			const value = await fn();
			if (value) return value;
		} catch {
			// keep polling
		}
		await new Promise((r) => setTimeout(r, 200));
	}
	throw new Error(`timed out: ${label}`);
}

function runSeed(mainId, students) {
	execFileSync(
		'npx',
		[
			'tsx',
			'apps/join-class/scripts/seed-classroom.ts',
			`--step=${PROPOSALS_STEP}`,
			'--seated',
			'--tokens',
			`--students=${students}`,
			`--id=${mainId}`,
		],
		{ cwd: REPO, env: process.env, stdio: ['ignore', 'ignore', 'inherit'] },
	);

	return JSON.parse(readFileSync(join(HERE, '..', '.seed-output.json'), 'utf8'));
}

/**
 * A Hebrew lesson at the Proposals step with every student at ONE table and the
 * table at "write": the first tap any of them makes is "I want to write".
 * `estimate` is written to `statementSettings.impactEstimate` (omit to leave the
 * feature as a new lesson has it: off).
 */
export async function seedWritingLesson({ mainId, students, estimate }) {
	const seed = runSeed(mainId, students);
	const { db, auth } = admin();
	const now = Date.now();
	const tableId = `${mainId}--1`;
	const names = seed.students.map((_, i) => STUDENT_NAMES[i % STUDENT_NAMES.length]);

	await db.doc(`statements/${mainId}`).update({
		statement: LESSON_TITLE,
		defaultLanguage: 'he',
		forceLanguage: true,
		...(estimate ? { 'statementSettings.impactEstimate': estimate } : {}),
		lastUpdate: now,
	});
	// The scope the create trigger stamps (the emulator's trigger queue can lag).
	for (const q of (await db.collection('statements').where('parentId', '==', mainId).get()).docs) {
		await q.ref.update({ accessScope: 'open' });
	}
	await db.doc(`statements/${seed.challengeId}`).update({ statement: QUESTION, lastUpdate: now });

	// The seed makes tables of four; the demo wants the whole group at one table.
	for (const table of seed.tables) {
		if (table.tableId !== tableId) await db.doc(`classTables/${table.tableId}`).delete();
	}
	await db.doc(`classTables/${tableId}`).set({
		tableId,
		mainId,
		n: 1,
		memberUids: seed.students.map((s) => s.uid),
		noDeviceMembers: [],
		step: 'write',
		askerUid: null,
		turn: 1,
		proposalsTurn: 1,
		writingMode: 'each',
		writingLocked: false,
		spokenUids: [],
		usedQuestionIds: [],
		writtenUids: [],
		updatedAt: now,
	});
	for (let i = 0; i < seed.students.length; i++) {
		const { uid } = seed.students[i];
		await auth.updateUser(uid, { displayName: names[i] });
		await db.doc(`statementsSubscribe/${uid}--${mainId}`).update({
			tableId,
			'user.displayName': names[i],
			'statement.statement': LESSON_TITLE,
			lastUpdate: now,
		});
	}

	return {
		mainId,
		tableId,
		challengeId: seed.challengeId,
		classCode: seed.classCode,
		teacher: seed.teacher,
		students: seed.students.map((s, i) => ({ uid: s.uid, name: names[i] })),
	};
}

/** Sign the page in as `uid` through the app's own auth instance, then open `path`. */
export async function signInAs(page, uid, path) {
	const token = await admin().auth.createCustomToken(uid);
	await page.goto(`${BASE_URL}/login`, { waitUntil: 'domcontentloaded' });
	await page.evaluate(async (customToken) => {
		const authMod = await import('/node_modules/.vite/deps/firebase_auth.js');
		const { auth } = await import('/src/lib/firebase.ts');
		await authMod.signInWithCustomToken(auth, customToken);
	}, token);
	await page.goto(`${BASE_URL}${path}`, { waitUntil: 'domcontentloaded' });
}

export const studentPath = (mainId) => `/m/${mainId}`;
export const teacherPath = (mainId) => `/t/${mainId}`;
