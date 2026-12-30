import { CLASS_AWAY_MARKS_COLLECTION, needsStudentDocId } from '@freedi/shared-types';
import type { ClassAwayMark } from '@freedi/shared-types';
import { serverNow } from '../classroom/serverClock';
import { db, doc, setDoc } from '../firebase';
import { captureException } from '../sentry';
import { getUserState } from '../user';
import { needsStore } from './gameListeners';
import { teacherChecks } from './teacherCheck';

/**
 * The mark of a phone that left the game screen (IA needs-after-doron G), for the teacher's
 * private page only: one write when hidden, one when visible again, a few per game. It never
 * reaches the screen: what fails here is reported and forgotten.
 */

export const AWAY_WRITES_MAX = 20;

interface Kept {
	writes: number;
	away: boolean;
}

const keyOf = (mainId: string): string => `needsAway:${mainId}`;
const memory = new Map<string, Kept>();

function read(mainId: string): Kept {
	try {
		const stored = JSON.parse(localStorage.getItem(keyOf(mainId)) ?? 'null') as Kept | null;
		if (typeof stored?.writes === 'number') return stored;
	} catch {
		// A browser that keeps nothing: this visit counts for itself.
	}

	return memory.get(mainId) ?? { writes: 0, away: false };
}

function keep(mainId: string, kept: Kept): void {
	memory.set(mainId, kept);
	try {
		localStorage.setItem(keyOf(mainId), JSON.stringify(kept));
	} catch {
		// Kept in memory only.
	}
}

/** Leaving needs room for two writes: a mark that could not be cleared would stay for good. */
function isDue({ writes, away }: Kept, leaves: boolean): boolean {
	return leaves ? !away && writes + 2 <= AWAY_WRITES_MAX : away && writes < AWAY_WRITES_MAX;
}

/** The uid to mark for, while this game is on and has the teacher's check. */
function markedUid(mainId: string): string | null {
	const { game } = needsStore;
	const uid = getUserState().user?.uid;
	if (!uid || game?.mainId !== mainId || game.status !== 'live' || !teacherChecks(game))
		return null;

	return uid;
}

function mark(mainId: string, leaves: boolean): void {
	const uid = markedUid(mainId);
	if (!uid) return;
	const kept = read(mainId);
	if (!isDue(kept, leaves)) return;
	keep(mainId, { writes: kept.writes + 1, away: leaves });
	const now = serverNow();
	const data: ClassAwayMark = { mainId, uid, updatedAt: now, ...(leaves ? { awayAt: now } : {}) };
	void setDoc(doc(db, CLASS_AWAY_MARKS_COLLECTION, needsStudentDocId(mainId, uid)), data).catch(
		(error: unknown) => {
			// A refused return (the lesson is paused): the server still says "away".
			if (!leaves) keep(mainId, { ...read(mainId), away: true });
			captureException(error, { operation: 'needs.awayMark', mainId });
		},
	);
}

export interface AwayMarks {
	/** Call when the game may have changed: a mark left standing is cleared once it is live. */
	sync: () => void;
	stop: () => void;
}

/** Follows this screen being seen or not. */
export function startAwayMarks(mainId: string): AwayMarks {
	let wasLive = false;
	const onChange = (): void => mark(mainId, document.visibilityState === 'hidden');
	// A killed tab, or a return while the game was paused, left no "back" behind.
	const sync = (): void => {
		const isLive = markedUid(mainId) !== null;
		if (isLive && !wasLive && document.visibilityState === 'visible') mark(mainId, false);
		wasLive = isLive;
	};
	document.addEventListener('visibilitychange', onChange);
	sync();

	return { sync, stop: () => document.removeEventListener('visibilitychange', onChange) };
}
