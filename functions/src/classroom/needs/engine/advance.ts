import type { Firestore } from 'firebase-admin/firestore';
import {
	CLASS_NEEDS_GAMES_COLLECTION,
	NEEDS_GAME_STATUS,
	WORK_STATUS,
	clockForPart,
	isDue,
	nextPosition,
	overClock,
} from '@freedi/shared-types';
import type { ClassNeedsGame, GameWork } from '@freedi/shared-types';

/**
 * The one mover of a needs game's step (architecture 3.2). The teacher's screen,
 * thirty phones and the sweep may all ask at once: `seq` and a conditional write
 * let exactly one of them through, and the rest learn that the class already moved.
 */

export type AdvanceRefusal =
	| 'no-game'
	/** Someone already moved it (or the teacher changed the clock). */
	| 'moved'
	| 'not-live'
	| 'not-due';

export interface AdvanceResult {
	moved: boolean;
	refusal?: AdvanceRefusal;
	/** The position after the call; absent only when there is no game. */
	seq?: number;
}

type GameChange = Pick<ClassNeedsGame, 'stepIndex' | 'partIndex' | 'clock'> & { work?: GameWork };

/** Why this nudge must not move the class, or null. */
function refusalOf(
	game: ClassNeedsGame | undefined,
	expectedSeq: number,
	now: number,
): AdvanceRefusal | null {
	if (!game) return 'no-game';
	if (game.seq !== expectedSeq) return 'moved';
	if (game.status !== NEEDS_GAME_STATUS.live) return 'not-live';
	if (!isDue(game.clock, now)) return 'not-due';

	return null;
}

/** What the game doc becomes when the current part ends at `now`. Knows no step by name. */
export function advanced(game: ClassNeedsGame, now: number): GameChange {
	const next = nextPosition(game.plan, game.stepIndex, game.partIndex);
	if (!next) {
		return {
			stepIndex: game.stepIndex,
			partIndex: game.partIndex,
			clock: overClock(game.clock, now),
		};
	}
	const step = game.plan.steps[next.stepIndex];
	const part = step.parts[next.partIndex];

	return {
		...next,
		clock: clockForPart(part, now),
		...(part.until === 'work' && part.seconds === 0
			? {
					work: {
						key: `${step.key}.${part.key}`,
						status: WORK_STATUS.running,
						startedAt: now,
						attempt: 1,
					},
				}
			: {}),
	};
}

/** gRPC codes of a conditional write that lost: the doc changed since it was read. */
const FAILED_PRECONDITION = 9;
const ABORTED = 10;
/** Another field of the game doc may change between read and write; then the nudge looks again. */
const MAX_LOOKS = 5;

function lostTheRace(error: unknown): boolean {
	const code = (error as { code?: unknown } | null)?.code;

	return code === FAILED_PRECONDITION || code === ABORTED;
}

/**
 * Moves the class if its part is over. Not a transaction on purpose: thirty phones
 * reading and then writing one doc under transaction locks held each other up for
 * seconds (measured in Phase 0e). A write that succeeds only on the version it read
 * lets one through and turns the others away at once.
 */
export async function advanceIfDue(
	firestore: Firestore,
	mainId: string,
	expectedSeq: number,
	now: number,
): Promise<AdvanceResult> {
	const ref = firestore.collection(CLASS_NEEDS_GAMES_COLLECTION).doc(mainId);

	for (let look = 1; ; look++) {
		const snap = await ref.get();
		const game = snap.data() as ClassNeedsGame | undefined;
		const refusal = refusalOf(game, expectedSeq, now);
		if (refusal || !game) {
			return { moved: false, refusal: refusal ?? 'no-game', ...(game ? { seq: game.seq } : {}) };
		}
		const seq = game.seq + 1;
		try {
			await ref.update(
				{ ...advanced(game, now), seq, updatedAt: now },
				{ lastUpdateTime: snap.updateTime },
			);

			return { moved: true, seq };
		} catch (error) {
			if (!lostTheRace(error) || look >= MAX_LOOKS) throw error;
		}
	}
}
