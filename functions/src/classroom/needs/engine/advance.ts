import type { Firestore } from 'firebase-admin/firestore';
import { isDue } from '@freedi/shared-types';
import type { ClassNeedsGame } from '@freedi/shared-types';
import { changeGame } from './gameRef';
import { isLive } from './live';
import { advanced } from './position';

/**
 * The one mover of a needs game when time runs out (architecture 3.2). The teacher's
 * screen, thirty phones and the sweep may all ask at once: `seq` and a conditional write
 * let exactly one of them through, and the rest learn that the class already moved.
 */

export type AdvanceRefusal =
	| 'no-game'
	/** Someone already moved it (or the teacher changed the clock). */
	| 'moved'
	| 'not-live'
	| 'not-due';

export type AdvanceResult =
	| { moved: true; game: ClassNeedsGame }
	/** The game as it is; absent only when there is none. */
	| { moved: false; refusal: AdvanceRefusal; game?: ClassNeedsGame };

/** Why this nudge must not move the class, or null. */
function refusalOf(game: ClassNeedsGame, expectedSeq: number, now: number): AdvanceRefusal | null {
	if (game.seq !== expectedSeq) return 'moved';
	if (!isLive(game)) return 'not-live';

	return isDue(game.clock, now) ? null : 'not-due';
}

/** Moves the class if its part is over. The caller that moved it then runs the work owed. */
export async function advanceIfDue(
	firestore: Firestore,
	mainId: string,
	expectedSeq: number,
	now: number,
): Promise<AdvanceResult> {
	const result = await changeGame<AdvanceRefusal>(firestore, mainId, now, (game) => {
		const refusal = refusalOf(game, expectedSeq, now);

		return refusal ? { refusal } : { change: advanced(game, now) };
	});

	return result.changed
		? { moved: true, game: result.game }
		: { moved: false, refusal: result.refusal, game: result.game };
}
