/**
 * Phase 0e: thirty phones nudge the game clock at the end of each part.
 * Every phone is its own Firestore client with its own listener; the server side is the
 * real `advanceIfDue`. Checks that each part end moves the class exactly once, and measures
 * the time from `endsAt` until each phone sees the new part.
 *
 * Needs a Firestore emulator only (see docs/design/class-needs-game/clock-test-2026-12-21.md):
 *   firebase emulators:exec --only firestore --project demo-needs-clock --config <open rules> \
 *     "cd functions && npx tsx scripts/needsGame/clockContention.ts"
 */
import { initializeApp as initAdmin } from 'firebase-admin/app';
import { getFirestore as adminFirestore } from 'firebase-admin/firestore';
import { deleteApp, initializeApp } from 'firebase/app';
import { connectFirestoreEmulator, doc, getFirestore, onSnapshot } from 'firebase/firestore';
import { nudgeDelayMs, startClock } from '@freedi/shared-types';
import type { ClassNeedsGame } from '@freedi/shared-types';
import { advanceIfDue } from '../../src/classroom/needs/engine/advance';

const PROJECT = 'demo-needs-clock';
const PHONES = 30;
const MOVES = 12;
const PART_SECONDS = 1;
/** Separate admin clients stand in for separate function instances. */
const SERVERS = 6;
/** One network trip each way that a real phone pays and this machine does not. */
const TRIP_MS = 80;
const TARGET_P95_MS = 1500;

type Scenario = { name: string; delayOf: (phone: number) => number };
const SCENARIOS: Scenario[] = [
	{ name: 'teacher screen awake', delayOf: (i) => (i === 0 ? 0 : nudgeDelayMs(`phone-${i}-x7Qp`)) },
	{ name: 'teacher screen asleep', delayOf: (i) => nudgeDelayMs(`phone-${i}-x7Qp`) },
	{ name: 'all thirty at once', delayOf: () => 0 },
];

const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST ?? '').split(':');
if (!host || !port) throw new Error('Run inside `firebase emulators:exec --only firestore`.');

const sleep = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));
const percentile = (values: number[], p: number): number =>
	[...values].sort((a, b) => a - b)[Math.min(values.length - 1, Math.floor(values.length * p))];

const servers = Array.from({ length: SERVERS }, (_, i) =>
	adminFirestore(initAdmin({ projectId: PROJECT }, `server-${i}`)),
);
const phones = Array.from({ length: PHONES }, (_, i) => {
	const app = initializeApp({ projectId: PROJECT, apiKey: 'demo' }, `phone-${i}`);
	const store = getFirestore(app);
	connectFirestoreEmulator(store, host, Number(port));

	return { app, store };
});

async function play(scenario: Scenario): Promise<boolean> {
	const mainId = `clock-${scenario.name.replace(/ /g, '-')}`;
	const steps = Array.from({ length: MOVES + 1 }, (_, i) => ({
		key: `s${i}`,
		type: 'opening',
		parts: [{ key: 'watch', seconds: PART_SECONDS }],
	}));
	const lateness: number[] = [];
	const callMs: number[] = [];
	const seenSteps: number[][] = phones.map(() => []);
	let moves = 0;
	let calls = 0;
	let errors = 0;
	const game = {
		mainId,
		kind: 'needs',
		plan: { steps },
		stepIndex: 0,
		partIndex: 0,
		seq: 0,
		status: 'live',
	};
	const ref = servers[0].collection('classNeedsGames').doc(mainId);
	await ref.set({ ...game, clock: startClock(PART_SECONDS * 1000 * 3, Date.now()) });

	const stops = phones.map(({ store }, i) => {
		let seq = -1;
		let lastEnd = 0;

		return onSnapshot(doc(store, 'classNeedsGames', mainId), (snap) => {
			const now = Date.now();
			const seen = snap.data() as ClassNeedsGame | undefined;
			if (!seen || seen.seq === seq) return;
			if (seq >= 0) lateness.push(now - lastEnd + 2 * TRIP_MS);
			seq = seen.seq;
			lastEnd = seen.clock.endsAt;
			seenSteps[i].push(seen.stepIndex);
			if (seen.stepIndex >= MOVES) return;
			setTimeout(
				async () => {
					if (seq !== seen.seq) return; // the class already moved: no call
					calls += 1;
					const started = Date.now();
					try {
						const answer = await advanceIfDue(servers[i % SERVERS], mainId, seen.seq, Date.now());
						if (answer.moved) moves += 1;
					} catch {
						errors += 1;
					}
					callMs.push(Date.now() - started);
				},
				Math.max(0, seen.clock.endsAt - now) + scenario.delayOf(i),
			);
		});
	});

	const giveUpAt = Date.now() + 20_000;
	while (seenSteps.some((s) => s[s.length - 1] !== MOVES) && Date.now() < giveUpAt) await sleep(50);
	await sleep(1500); // let the late losers answer
	stops.forEach((stop) => stop());

	const end = (await ref.get()).data() as ClassNeedsGame;
	const once = moves === MOVES && end.seq === MOVES && end.stepIndex === MOVES;
	const inOrder = seenSteps.every(
		(s) => s.every((step, i) => step === i) && s.length === MOVES + 1,
	);
	const p95 = percentile(lateness, 0.95);
	console.info(
		JSON.stringify({
			scenario: scenario.name,
			partEnds: MOVES,
			moves,
			finalSeq: end.seq,
			everyPhoneSawEveryStepOnce: inOrder,
			callsPerPartEnd: +(calls / MOVES).toFixed(1),
			errors,
			seenAfterEndMs: { p50: percentile(lateness, 0.5), p95, max: Math.max(...lateness) },
			callMs: { p50: percentile(callMs, 0.5), max: Math.max(...callMs) },
			pass: once && inOrder && p95 < TARGET_P95_MS,
		}),
	);

	return once && inOrder && p95 < TARGET_P95_MS;
}

async function main(): Promise<void> {
	const results: boolean[] = [];
	for (const scenario of SCENARIOS) results.push(await play(scenario));
	await Promise.all(phones.map(({ app }) => deleteApp(app)));
	process.exit(results.every(Boolean) ? 0 : 1);
}

void main();
