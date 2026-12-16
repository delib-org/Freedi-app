// A realistic teacher library for looking at the teacher's home (emulator only):
// three classes (one archived in Studio), four lesson plans with games, lessons in every
// state (not started, live mid-way, paused, ended yesterday, ended last month), and removed
// items (a plan, a game, a lesson). Lessons are made by the real callable `classStartLesson`,
// then moved to their state with firebase-admin.
//
//   npm run solo -- node apps/join-class/scripts/seed-teacher-home.mjs [--uid=teacher-ux] [--empty]
//
// --empty makes a brand-new teacher with nothing (the first-visit state).
// Prints { uid } on stdout. Sign the page in with e2e-auth.mjs signInTeacher(page, base, uid).
import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { randomUUID } from 'node:crypto';

const PROJECT_ID = process.env.GCLOUD_PROJECT ?? process.env.AGORA_PROJECT_ID ?? 'freedi-test';
const AUTH_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST ?? 'localhost:9099';
const FUNCTIONS_HOST = process.env.AGORA_FUNCTIONS_HOST ?? 'http://localhost:5001';
const REGION = process.env.AGORA_REGION ?? 'me-west1';
const DAY = 24 * 60 * 60 * 1000;
/** onStatementCreated replaces the creator's subscription with a plain set, so the list marker goes on after it settles. */
const TRIGGER_SETTLE_MS = 10000;
const marks = [];

const arg = (name, fallback) =>
	process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] ?? fallback;
const uid = arg('uid', 'teacher-ux');
const empty = process.argv.includes('--empty');

const app = getApps()[0] ?? initializeApp({ projectId: PROJECT_ID });
const db = getFirestore(app);
const auth = getAuth(app);

async function idToken() {
	try {
		await auth.createUser({ uid, email: `${uid}@example.test`, displayName: 'מורה לדוגמה' });
	} catch {
		// already there
	}
	const custom = await auth.createCustomToken(uid, { email: `${uid}@example.test` });
	const res = await fetch(
		`http://${AUTH_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=fake`,
		{
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ token: custom, returnSecureToken: true }),
		},
	);
	const body = await res.json();
	if (!body.idToken) throw new Error(`no id token: ${JSON.stringify(body)}`);

	return body.idToken;
}

async function call(token, name, data) {
	const res = await fetch(`${FUNCTIONS_HOST}/${PROJECT_ID}/${REGION}/${name}`, {
		method: 'POST',
		headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
		body: JSON.stringify({ data }),
	});
	const body = await res.json();
	if (body.error) throw new Error(`${name}: ${JSON.stringify(body.error)}`);

	return body.result;
}

const snapshot = (challenge) => ({
	questions: [
		{ key: 'c', text: challenge, classRole: 'challenge', order: 0 },
		{ key: 'g1', text: 'מה מרוויחים מהכלל?', classRole: 'guiding', order: 1 },
	],
	paragraphs: [],
	introVideos: [],
	settings: {},
	defaultLanguage: 'he',
	forceLanguage: true,
});

async function plan(planId, title, ageDays, games) {
	const at = Date.now() - ageDays * DAY;
	await db.doc(`classPlans/${planId}`).set({ planId, title, ownerUid: uid, createdAt: at, lastUpdate: at });
	for (const [order, g] of games.entries()) {
		await db.doc(`classPlans/${planId}/games/${g.id}`).set({
			gameId: g.id,
			planId,
			ownerUid: uid,
			title: g.title,
			order,
			snapshot: snapshot(g.challenge),
			createdAt: at,
			lastUpdate: at,
		});
	}
}

async function lesson(token, { planId, gameId, classId, ageDays, state, step = 0, removed = false }) {
	const newMainId = randomUUID();
	await call(token, 'classStartLesson', { planId, gameId, classId, newMainId });
	const at = Date.now() - ageDays * DAY;
	const ref = db.doc(`statements/${newMainId}`);
	const patch = { createdAt: at, 'statementSettings.lessonPlan.stepIndex': step };
	if (state !== 'live') patch['statementSettings.lessonPlan.status'] = state;
	if (removed) patch['statementSettings.lessonRemovedAt'] = Date.now() - DAY;
	await ref.update(patch);
	marks.push({ id: newMainId, at });

	return newMainId;
}

async function main() {
	const token = await idToken();
	if (empty) {
		console.info(JSON.stringify({ uid }));

		return;
	}
	const now = Date.now();
	await db.doc('agoraSchools/s-ux').set({
		schoolId: 's-ux', name: 'חטיבת ביניים אלון', status: 'active',
		teacherMap: { [uid]: true }, teacherIds: [uid], createdAt: now, lastUpdate: now,
	});
	const cls = (id, name, status) =>
		db.doc(`agoraClasses/${id}`).set({
			classId: id, schoolId: 's-ux', name, teacherIds: [uid], teacherMap: { [uid]: true },
			classCode: id.toUpperCase().slice(0, 6), memberCount: 28, status, createdAt: now, lastUpdate: now,
		});
	await cls(`${uid}-c92`, 'ט׳2', 'active');
	await cls(`${uid}-c94`, 'ט׳4', 'active');
	await cls(`${uid}-c81`, 'ח׳1', 'active');
	await cls(`${uid}-c79`, 'ז׳9 (תשפ״ה)', 'archived');

	await plan(`${uid}-p1`, 'בריונות ברשת', 2, [
		{ id: `${uid}-g11`, title: 'לדווח או לשתוק?', challenge: 'מה עושים כשרואים חבר נפגע ברשת?' },
		{ id: `${uid}-g12`, title: 'צילום מסך בקבוצה', challenge: 'מותר להעביר צילום מסך מקבוצה סגורה?' },
	]);
	await plan(`${uid}-p2`, 'טלפונים בבית הספר', 5, [
		{ id: `${uid}-g21`, title: 'איסור טלפונים בשיעור', challenge: 'האם לאסור טלפונים בזמן שיעור?' },
	]);
	await plan(`${uid}-p3`, 'זכויות בעלי חיים', 30, [
		{ id: `${uid}-g31`, title: 'גן חיות בעיר', challenge: 'האם לסגור את גן החיות העירוני?' },
	]);
	await plan(`${uid}-p4`, 'טיול שנתי', 60, [
		{ id: `${uid}-g41`, title: 'לאן נוסעים?', challenge: 'לאן ייצא הטיול השנתי?' },
	]);

	const p1 = { planId: `${uid}-p1` };
	await lesson(token, { ...p1, gameId: `${uid}-g11`, classId: `${uid}-c92`, ageDays: 0, state: 'live', step: 3 });
	await lesson(token, { ...p1, gameId: `${uid}-g11`, classId: `${uid}-c94`, ageDays: 1, state: 'ended', step: 7 });
	await lesson(token, { ...p1, gameId: `${uid}-g12`, classId: `${uid}-c81`, ageDays: 0, state: 'live', step: 0 });
	await lesson(token, { ...p1, gameId: `${uid}-g11`, classId: null, ageDays: 3, state: 'paused', step: 4 });
	await lesson(token, { planId: `${uid}-p2`, gameId: `${uid}-g21`, classId: `${uid}-c92`, ageDays: 5, state: 'ended', step: 8 });
	await lesson(token, { planId: `${uid}-p2`, gameId: `${uid}-g21`, classId: `${uid}-c94`, ageDays: 4, state: 'open', step: 8 });
	await lesson(token, { planId: `${uid}-p3`, gameId: `${uid}-g31`, classId: `${uid}-c81`, ageDays: 30, state: 'ended', step: 8, removed: true });
	await lesson(token, { planId: `${uid}-p3`, gameId: `${uid}-g31`, classId: `${uid}-c92`, ageDays: 28, state: 'ended', step: 8 });

	// removed: a whole plan (with no lessons: deletable), and a second game of plan 2
	await db.doc(`classPlans/${uid}-p4`).update({ removedAt: now - 2 * DAY });
	await db.doc(`classPlans/${uid}-p2/games/${uid}-g22`).set({
		gameId: `${uid}-g22`, planId: `${uid}-p2`, ownerUid: uid, title: 'טלפון בהפסקה', order: 1,
		snapshot: snapshot('האם מותר טלפון בהפסקה?'), createdAt: now - 10 * DAY, lastUpdate: now - 10 * DAY,
		removedAt: now - 3 * DAY,
	});
	await new Promise((resolve) => setTimeout(resolve, TRIGGER_SETTLE_MS));
	for (const { id, at } of marks) {
		await db.doc(`statementsSubscribe/${uid}--${id}`).set({ openedInClass: at, lastUpdate: at }, { merge: true });
	}
	console.info(JSON.stringify({ uid }));
}

main().then(
	() => process.exit(0),
	(err) => {
		console.error(err);
		process.exit(1);
	},
);
