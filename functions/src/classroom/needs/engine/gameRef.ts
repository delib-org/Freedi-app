import type {
	DocumentReference,
	Firestore,
	UpdateData,
	DocumentData,
} from 'firebase-admin/firestore';
import { FieldValue } from 'firebase-admin/firestore';
import { CLASS_NEEDS_GAMES_COLLECTION } from '@freedi/shared-types';
import type { ClassNeedsGame } from '@freedi/shared-types';

/**
 * The one way the engine changes a game doc. Not a transaction on purpose: thirty
 * phones reading and then writing one doc under transaction locks held each other up
 * for seconds (measured in Phase 0e). A write that succeeds only on the version it
 * read lets one caller through; the others look again at what the doc became.
 */

export function needsGameRef(firestore: Firestore, mainId: string): DocumentReference {
	return firestore.collection(CLASS_NEEDS_GAMES_COLLECTION).doc(mainId);
}

/** New values of game fields. A key that is present but undefined removes the field. */
export type GameChange = Partial<ClassNeedsGame>;

export type Decision<R> = { change: GameChange } | { refusal: R };

export type ChangeResult<R> =
	| { changed: true; change: GameChange; game: ClassNeedsGame }
	| { changed: false; refusal: R; game: ClassNeedsGame }
	| { changed: false; refusal: 'no-game'; game?: undefined };

/** gRPC codes of a conditional write that lost: the doc changed since it was read. */
const FAILED_PRECONDITION = 9;
const ABORTED = 10;
/** Another field of the game doc may change between read and write; then the caller looks again. */
const MAX_LOOKS = 5;

export function lostTheRace(error: unknown): boolean {
	const code = (error as { code?: unknown } | null)?.code;

	return code === FAILED_PRECONDITION || code === ABORTED;
}

export function toUpdate(change: GameChange): UpdateData<DocumentData> {
	return Object.fromEntries(
		Object.entries(change).map(([key, value]) => [
			key,
			value === undefined ? FieldValue.delete() : value,
		]),
	);
}

/** Reads the game, lets `decide` answer from it, and writes only if nothing changed meanwhile. */
export async function changeGame<R extends string>(
	firestore: Firestore,
	mainId: string,
	now: number,
	decide: (game: ClassNeedsGame) => Decision<R>,
): Promise<ChangeResult<R>> {
	const ref = needsGameRef(firestore, mainId);

	for (let look = 1; ; look++) {
		const snap = await ref.get();
		const game = snap.data() as ClassNeedsGame | undefined;
		if (!game) return { changed: false, refusal: 'no-game' };
		const decision = decide(game);
		if ('refusal' in decision) return { changed: false, refusal: decision.refusal, game };
		const change: GameChange = { ...decision.change, updatedAt: now };
		try {
			await ref.update(toUpdate(change), { lastUpdateTime: snap.updateTime });

			return { changed: true, change, game: { ...game, ...change } };
		} catch (error) {
			if (!lostTheRace(error) || look >= MAX_LOOKS) throw error;
		}
	}
}
