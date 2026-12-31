// A student's phone without a screen, for a whole class of them: the app's own listeners, writes
// and "the time is up", through the real rules and callables, and a count of what each one costs.
import { deleteApp, initializeApp } from 'firebase/app';
import {
	connectAuthEmulator,
	inMemoryPersistence,
	initializeAuth,
	signInAnonymously,
} from 'firebase/auth';
import {
	connectFirestoreEmulator,
	doc,
	getDoc,
	getFirestore,
	onSnapshot,
	setDoc,
	updateDoc,
	writeBatch,
} from 'firebase/firestore';
import { connectFunctionsEmulator, getFunctions, httpsCallable } from 'firebase/functions';
import { campOf, groupQuestionOf, nudgeDelayMs } from '@freedi/shared-types';
import { AUTH_PORT, FIRESTORE_PORT, FUNCTIONS_PORT, PROJECT_ID } from './e2e-env.mjs';
import { createNudger } from '../src/lib/needs/nudge.ts';
import { readyAt } from '../src/lib/needs/ratingView.ts';
import { roundView } from '../src/lib/needs/speakerView.ts';

const REGION = 'me-west1';
/** After the reading time, so the server, whose clock decides, agrees that it passed. */
const READ_MARGIN_MS = 200;
const pause = (ms) => new Promise((done) => setTimeout(done, ms));

export async function openPhone(mainId, name) {
	const app = initializeApp({ projectId: PROJECT_ID, apiKey: 'emulator' }, `phone-${name}`);
	const auth = initializeAuth(app, { persistence: inMemoryPersistence });
	connectAuthEmulator(auth, `http://localhost:${AUTH_PORT}`, { disableWarnings: true });
	const db = getFirestore(app);
	connectFirestoreEmulator(db, 'localhost', Number(FIRESTORE_PORT));
	const functions = getFunctions(app, REGION);
	connectFunctionsEmulator(functions, 'localhost', Number(FUNCTIONS_PORT));
	const { user } = await signInAnonymously(auth);
	const { uid } = user;

	const cost = { reads: 0, writes: 0, calls: 0 };
	const errors = [];
	const stops = [];
	const seen = {};
	let waiting = [];

	const student = httpsCallable(functions, 'classNeedsStudent');
	const call = async (req) => {
		cost.calls += 1;

		return (await student({ mainId, ...req })).data;
	};
	const write = (promise) => {
		cost.writes += 1;

		return promise;
	};
	const settle = () => {
		waiting = waiting.filter(({ test, done }) => {
			if (!test()) return true;
			done();

			return false;
		});
	};
	const watch = (key, path, then = () => undefined) =>
		stops.push(
			onSnapshot(
				doc(db, path),
				(snap) => {
					if (!snap.metadata.hasPendingWrites) cost.reads += 1;
					seen[key] = snap.data();
					then(seen[key]);
					settle();
				},
				(error) => errors.push(`${name} ${key}: ${error.code}`),
			),
		);

	const main = (await getDoc(doc(db, `statements/${mainId}`))).data();
	const subPath = `statementsSubscribe/${uid}--${mainId}`;
	const now = Date.now();
	await write(
		setDoc(doc(db, subPath), {
			statementsSubscribeId: `${uid}--${mainId}`,
			userId: uid,
			statementId: mainId,
			statement: main,
			user: { uid, displayName: name, photoURL: null, isAnonymous: true },
			role: 'member',
			parentId: main.parentId,
			statementType: main.statementType,
			topParentId: main.topParentId,
			lastUpdate: now,
			createdAt: now,
		}),
	);

	const nudger = createNudger({
		delayMs: nudgeDelayMs(uid),
		now: Date.now,
		call: (expectedSeq) => call({ action: 'nudge', expectedSeq }),
	});
	stops.push(() => nudger.stop());
	const own = (collection) => `${collection}/${mainId}--${uid}`;
	watch('main', `statements/${mainId}`);
	watch('game', `classNeedsGames/${mainId}`, (game) => nudger.watch(game));
	watch('sub', subPath, (sub) => {
		if (!sub?.tableId || sub.tableId === seen.tableId) return;
		seen.tableId = sub.tableId;
		watch('table', `classTables/${sub.tableId}`);
	});

	return {
		name,
		uid,
		cost,
		errors,
		seen,

		/** Where the class stands on this phone, as `step.part`. */
		at() {
			const { plan, stepIndex, partIndex } = seen.game ?? {};
			const step = plan?.steps[stepIndex];

			return step ? `${step.key}.${step.parts[partIndex].key}` : '';
		},

		/** Which part of the game, from 0: the parts of the question rounds repeat their names. */
		part: () => seen.game?.partIndex,
		/** What the group talks about, by the rule the app itself uses. */
		question: () => groupQuestionOf(seen.game, seen.table),
		/** The speaking round as this student sees it. */
		round: () => roundView(seen.game, seen.table, Date.now(), uid),
		/** takeFloor, endTurn or skipTurn, in the round the class or the group is at. */
		floor: (action, partIndex) => call({ action, tableId: seen.tableId, partIndex }),
		choose: (round, key) => call({ action: 'chooseQuestion', tableId: seen.tableId, round, key }),
		ask: (round, text) => call({ action: 'askOwnQuestion', tableId: seen.tableId, round, text }),

		until(test, label, ms) {
			return new Promise((done, fail) => {
				const timer = setTimeout(() => fail(new Error(`${name} waits for ${label}`)), ms);
				waiting.push({ test, done: () => (clearTimeout(timer), done()) });
				settle();
			});
		},

		chooseSide(side) {
			const batch = writeBatch(db);
			batch.set(
				doc(db, `classSides/${uid}--${mainId}`),
				{ userId: uid, mainId, side, camp: campOf(side), lastUpdate: Date.now() },
				{ merge: true },
			);
			batch.update(doc(db, subPath), { sidePickedAt: Date.now() });
			cost.writes += 1;

			return write(batch.commit());
		},

		/** The emulator starts a process for each call at once: they start before the clock does. */
		wake: () => call({ action: 'nudge', expectedSeq: seen.game.seq }),
		sendNeed: (text) => call({ action: 'sendNeed', text }),

		/** One write for each tap, as the app does. */
		async pick(ranked) {
			for (let n = 1; n <= ranked.length; n++) {
				await write(
					setDoc(
						doc(db, own('classNeedChoices')),
						{
							mainId,
							uid,
							ranked: ranked.slice(0, n),
							needsVersion: seen.game.needsVersion,
							updatedAt: Date.now(),
						},
						{ merge: true },
					),
				);
			}
		},

		watchProposal: () => watch('proposal', `classGroupProposals/${seen.tableId}`),
		takePen: () => call({ action: 'claimPen', tableId: seen.tableId }),
		send: (text) => call({ action: 'send', tableId: seen.tableId, body: { form: 'text', text } }),
		saveDraft: (text) =>
			write(
				updateDoc(doc(db, `classGroupProposals/${seen.tableId}`), {
					draft: { form: 'text', text },
					draftAt: Date.now(),
					draftBy: uid,
				}),
			),

		watchSet: () => watch('set', own('classComparisons')),
		/** Puts a proposal under each need, one write for each. */
		async place(chooseKey) {
			const placements = {};
			for (const needId of seen.set.rows) {
				placements[needId] = chooseKey(seen.set);
				const done = Object.keys(placements).length === seen.set.rows.length;
				await write(
					updateDoc(doc(db, own('classComparisons')), {
						placements: { ...placements },
						...(done ? { doneAt: Date.now() } : {}),
					}),
				);
			}
		},

		watchRatings: () => watch('ratings', own('classProposalRatings')),
		rateSet: () => call({ action: 'rateSet' }),
		comment: (key, text) => call({ action: 'comment', key, text }),
		markMissing: (key, needId) => call({ action: 'markMissing', key, needId }),

		/**
		 * Gives a face to every proposal in hand that has none, each after its reading time, as
		 * long as `open()`. `faceOf(card)` is the face; `then(card)` runs after each face.
		 * Returns the reasons the server refused a face for.
		 */
		async rateHand(faceOf, open, then = () => undefined) {
			const faces = { ...(seen.ratings?.ratings ?? {}) };
			const refused = [];
			while (open()) {
				const cards = seen.ratings?.cards ?? [];
				const card = cards.find(({ key }) => !(key in faces));
				if (!card) break;
				const wait = readyAt(card, cards, faces, seen.game) - Date.now() + READ_MARGIN_MS;
				if (wait > 0) await pause(wait);
				if (!open()) break;
				const value = faceOf(card);
				const answer = await call({ action: 'rate', key: card.key, value });
				if (!answer.ok && answer.reason === 'too-soon') {
					refused.push(answer.reason);
					await pause(READ_MARGIN_MS);
					continue;
				}
				faces[card.key] = value;
				if (answer.ok) await then(card);
				else refused.push(answer.reason);
			}

			return refused;
		},

		/** What the rules must refuse: every other student's and group's own docs. */
		async canRead(path) {
			return getDoc(doc(db, path)).then(
				() => true,
				() => false,
			);
		},

		async close() {
			for (const stop of stops) stop();
			await deleteApp(app);
		},
	};
}
