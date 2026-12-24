import m from 'mithril';
import { CLASS_NEEDS_GAMES_COLLECTION, nudgeDelayMs } from '@freedi/shared-types';
import type { ClassNeedsGame, ClassNeedsOk } from '@freedi/shared-types';
import { db, doc } from '../firebase';
import type { Unsubscribe } from '../firebase';
import { CLASS_LISTENER_KINDS, resilientOnSnapshot } from '../resilientListeners';
import { serverNow } from '../classroom/serverClock';
import { getUserState } from '../user';
import { classNeedsStudent, classNeedsTeacher } from './api';
import { cacheGame, readCachedGame } from './gameCache';
import { createNudger } from './nudge';

/** The one game on this screen, live. Views read it; only `watchNeedsGame` writes it. */
export interface NeedsStore {
	mainId: string | null;
	game: ClassNeedsGame | null;
	/** The server has answered; before that `game` may be the copy kept on this device. */
	live: boolean;
	/** When this screen started to wait for the server (local ms). */
	waitingSince: number;
}

export const needsStore: NeedsStore = {
	mainId: null,
	game: null,
	live: false,
	waitingSince: 0,
};

type SeqListener = (seq: number) => void;
const seqListeners = new Set<SeqListener>();

/** Resolves when this screen reads that the class left `seq`, whoever moved it. */
export function whenClassMoves(seq: number): { promise: Promise<ClassNeedsOk>; stop: () => void } {
	let listener: SeqListener = () => undefined;
	const promise = new Promise<ClassNeedsOk>((resolve) => {
		listener = (now) => {
			if (now > seq) resolve({ ok: true, seq: now });
		};
	});
	seqListeners.add(listener);

	return { promise, stop: () => void seqListeners.delete(listener) };
}

/** No answer for this long: the screen says the network is slow. */
export const SLOW_AFTER_MS = 4_000;

export type NeedsRole = 'student' | 'teacher';

export function watchNeedsGame(
	mainId: string,
	role: NeedsRole,
	onFirstRead: () => void = () => undefined,
): Unsubscribe {
	const call = role === 'teacher' ? classNeedsTeacher : classNeedsStudent;
	const nudger = createNudger({
		delayMs: role === 'teacher' ? 0 : nudgeDelayMs(getUserState().user?.uid ?? ''),
		now: serverNow,
		call: (expectedSeq) => call({ action: 'nudge', mainId, expectedSeq }),
	});
	Object.assign(needsStore, {
		mainId,
		game: readCachedGame(mainId),
		live: false,
		waitingSince: Date.now(),
	});
	const slowTimer = setTimeout(() => m.redraw(), SLOW_AFTER_MS);

	const stopListening = resilientOnSnapshot(
		CLASS_LISTENER_KINDS.needsGame,
		doc(db, CLASS_NEEDS_GAMES_COLLECTION, mainId),
		(snap) => {
			if (!snap.exists()) {
				// Not created yet, or deleted: there is no class to move.
				nudger.watch(null);

				return;
			}
			const first = !needsStore.live;
			const game = snap.data() as ClassNeedsGame;
			needsStore.game = game;
			needsStore.live = true;
			nudger.watch(game);
			cacheGame(game);
			for (const tell of seqListeners) tell(game.seq);
			if (first) onFirstRead();
			m.redraw();
		},
	);

	return () => {
		clearTimeout(slowTimer);
		stopListening();
		nudger.stop();
		if (needsStore.mainId !== mainId) return;
		Object.assign(needsStore, { mainId: null, game: null, live: false });
	};
}
