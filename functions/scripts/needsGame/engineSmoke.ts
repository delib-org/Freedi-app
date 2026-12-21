/**
 * Phase 3 smoke: the real callables and the real rules of the needs game, on emulators.
 *   1. A full game with one-second parts, moved only by five phones' nudges.
 *   2. The same game with every phone asleep, moved only by the sweep.
 *   3. A paused game does not move, and goes on with the time it had.
 *
 * Needs auth, firestore and functions emulators with the functions built:
 *   npx tsx scripts/needsGame/engineSmoke.ts    (from functions/, with GCLOUD_PROJECT and the
 *   FIRESTORE_/FIREBASE_AUTH_/FUNCTIONS_ EMULATOR_HOST variables; see scripts/solo.sh)
 */
import { initializeApp as initAdmin } from 'firebase-admin/app';
import { getFirestore as adminFirestore } from 'firebase-admin/firestore';
import { deleteApp, initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, signInAnonymously } from 'firebase/auth';
import { connectFirestoreEmulator, doc, getFirestore, onSnapshot } from 'firebase/firestore';
import {
	connectFunctionsEmulator,
	getFunctions,
	httpsCallable,
	type Functions,
} from 'firebase/functions';
import { functionConfig } from '@freedi/shared-types';
import type { ClassGameSnapshot, ClassNeedsGame, ClassNeedsResponse } from '@freedi/shared-types';
import { newGame } from '../../src/classroom/needs/engine/newGame';
import { sweepNeedsGames } from '../../src/classroom/needs/fn_classNeedsSweep';

const PROJECT = process.env.GCLOUD_PROJECT ?? '';
const hostOf = (name: string): [string, number] => {
	const [host, port] = (process.env[name] ?? '').split(':');
	if (!host || !port) throw new Error(`${name} is not set: run this against emulators only`);

	return [host, Number(port)];
};
const FIRESTORE = hostOf('FIRESTORE_EMULATOR_HOST');
const AUTH = hostOf('FIREBASE_AUTH_EMULATOR_HOST');
const FUNCTIONS = hostOf('FUNCTIONS_EMULATOR_HOST');
const PHONES = 5;
const PART_SECONDS = 1;
const PLAYED = [
	'waiting.countdown',
	'opening.watch',
	'side.choose',
	'tables.seat',
	'needs.round',
	'needs.write',
	'needsPick.review',
	'needsPick.pick',
	'groupProposal.round',
	'groupProposal.write',
	'compare.place',
	'results.talk',
].join(' ');

const admin = adminFirestore(initAdmin({ projectId: PROJECT }, 'smoke'));
const sleep = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

function check(ok: boolean, what: string): void {
	console.info(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
	if (!ok) throw new Error(what);
}

async function device(name: string) {
	const app = initializeApp({ projectId: PROJECT, apiKey: 'demo' }, name);
	const auth = getAuth(app);
	connectAuthEmulator(auth, `http://${AUTH.join(':')}`, { disableWarnings: true });
	const store = getFirestore(app);
	connectFirestoreEmulator(store, ...FIRESTORE);
	const functions = getFunctions(app, functionConfig.region);
	connectFunctionsEmulator(functions, ...FUNCTIONS);
	const { uid } = (await signInAnonymously(auth)).user;

	return { app, store, functions, uid };
}
type Device = Awaited<ReturnType<typeof device>>;

async function call(functions: Functions, name: string, data: object): Promise<ClassNeedsResponse> {
	return (await httpsCallable<object, ClassNeedsResponse>(functions, name)(data)).data;
}

async function newLesson(mainId: string, teacher: Device): Promise<void> {
	const snapshot: ClassGameSnapshot = {
		questions: [{ key: 'q', text: 'What should we do?', order: 0, classRole: 'challenge' }],
		paragraphs: [],
		introVideos: [],
		settings: { classGameKind: 'needs' },
	};
	const game = newGame(mainId, snapshot, Date.now());
	if (!game) throw new Error('no game');
	for (const step of game.plan.steps) {
		for (const part of step.parts) if (part.seconds > 0) part.seconds = PART_SECONDS;
	}
	await admin.doc(`statements/${mainId}`).set({
		statementId: mainId,
		statement: 'smoke',
		statementType: 'question',
		parentId: 'top',
		topParentId: mainId,
		creatorId: teacher.uid,
		statementSettings: {
			classGameKind: 'needs',
			lessonPlan: { steps: ['waiting'], stepIndex: 0, status: 'live' },
		},
	});
	await admin.doc(`classNeedsGames/${mainId}`).set(game);
}

const read = async (mainId: string): Promise<ClassNeedsGame> =>
	(await admin.doc(`classNeedsGames/${mainId}`).get()).data() as ClassNeedsGame;
const at = ({ plan, stepIndex, partIndex }: ClassNeedsGame): string =>
	`${plan.steps[stepIndex].key}.${plan.steps[stepIndex].parts[partIndex].key}`;
const isOver = (game: ClassNeedsGame): boolean => game.clock.state === 'over';

/** Listens like a phone, and nudges when the part it sees is over. Returns what it saw. */
function awake(phone: Device, mainId: string): { seen: string[]; stop: () => void } {
	const seen: string[] = [];
	let seq = -1;
	const stop = onSnapshot(doc(phone.store, 'classNeedsGames', mainId), (snap) => {
		const game = snap.data() as ClassNeedsGame | undefined;
		if (!game || game.seq === seq) return;
		seq = game.seq;
		const place = at(game);
		if (game.clock.state !== 'idle' && seen[seen.length - 1] !== place) seen.push(place);
		if (game.clock.state !== 'running') return;
		const { endsAt } = game.clock;
		setTimeout(
			() => {
				if (seq !== game.seq) return;
				call(phone.functions, 'classNeedsStudent', {
					action: 'nudge',
					mainId,
					expectedSeq: game.seq,
				}).catch((error: Error) => console.info(`     nudge failed: ${error.message}`));
			},
			Math.max(0, endsAt - Date.now()) + Math.random() * 200,
		);
	});

	return { seen, stop };
}

async function main(): Promise<void> {
	const teacher = await device('teacher');
	const phones = await Promise.all(Array.from({ length: PHONES }, (_, i) => device(`phone${i}`)));
	const run = Date.now();

	console.info('\n== moved by the phones only');
	const played = `smoke-phones-${run}`;
	await newLesson(played, teacher);
	const eyes = phones.map((phone) => awake(phone, played));
	const refused = await call(phones[0].functions, 'classNeedsTeacher', {
		action: 'start',
		mainId: played,
	}).catch((error: { code?: string }) => error.code);
	check(refused === 'functions/permission-denied', 'a student cannot start the game');
	const started = Date.now();
	await call(teacher.functions, 'classNeedsTeacher', { action: 'start', mainId: played });
	while (!isOver(await read(played))) {
		if (Date.now() - started > 90_000) throw new Error(`stuck at ${at(await read(played))}`);
		await sleep(250);
	}
	console.info(`     ${((Date.now() - started) / 1000).toFixed(1)} s for 12 parts of 1 s`);
	await sleep(500);
	check(
		eyes.every(({ seen }) => seen.join(' ') === PLAYED),
		`all ${PHONES} phones saw the same 12 parts, in order, once each`,
	);
	const last = await read(played);
	const parts = last.plan.steps.reduce((sum, step) => sum + step.parts.length, 0);
	// The start, one move into each later part, and the end of the last one.
	check(last.seq === parts, `the game changed ${last.seq} times for its ${parts} parts`);
	eyes.forEach(({ stop }) => stop());

	console.info('\n== moved by the sweep only');
	const asleep = `smoke-sweep-${run}`;
	await newLesson(asleep, teacher);
	await call(teacher.functions, 'classNeedsTeacher', { action: 'start', mainId: asleep });
	const places = [at(await read(asleep))];
	for (let i = 0; i < 20 && !isOver(await read(asleep)); i++) {
		// Later by a sweep's minute: the query and the engine read the time they are given.
		const { endsAt } = (await read(asleep)).clock;
		await sweepNeedsGames(admin, endsAt + 60_000);
		const place = at(await read(asleep));
		if (place !== places[places.length - 1]) places.push(place);
	}
	check(places.join(' ') === PLAYED, 'the same 12 parts with every device asleep');

	console.info('\n== paused');
	const paused = `smoke-paused-${run}`;
	await newLesson(paused, teacher);
	await call(teacher.functions, 'classNeedsTeacher', { action: 'start', mainId: paused });
	await call(teacher.functions, 'classSetLessonStatus', { action: 'pause', mainId: paused });
	const stood = await read(paused);
	await sleep(1_500);
	const answer = await call(phones[0].functions, 'classNeedsStudent', {
		action: 'nudge',
		mainId: paused,
		expectedSeq: stood.seq,
	});
	await sweepNeedsGames(admin, Date.now() + 600_000);
	check(!answer.ok && answer.reason === 'not-live', 'a nudge is refused while paused');
	check((await read(paused)).seq === stood.seq, 'neither a phone nor the sweep moved it');
	await call(teacher.functions, 'classSetLessonStatus', { action: 'resume', mainId: paused });
	const again = await read(paused);
	check(again.clock.state === 'running' && again.clock.endsAt > stood.clock.endsAt, 'it goes on');

	await Promise.all([teacher, ...phones].map(({ app }) => deleteApp(app)));
	console.info('\nAll good.');
}

main().then(
	() => process.exit(0),
	(error: Error) => {
		console.error(`\n${error.message}`);
		process.exit(1);
	},
);
