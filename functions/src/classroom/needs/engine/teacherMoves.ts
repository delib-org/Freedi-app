import type { Firestore } from 'firebase-admin/firestore';
import {
	CLOCK_STATE,
	NEEDS_PART,
	NEEDS_REFUSAL,
	PART_UNTIL,
	addMinute,
	runClock,
	stopClock,
} from '@freedi/shared-types';
import type { ClassNeedsGame, GameClock, GamePlanPart, NeedsRefusal } from '@freedi/shared-types';
import { handlerOf } from '../steps';
import type { HandlerOf } from '../steps';
import { changeGame, needsGameRef } from './gameRef';
import type { Decision } from './gameRef';
import { isLive } from './live';
import { partAt } from './partAt';
import { advanced, entryOf, movedTo, stoodTime, waitsForTeacher } from './position';

/**
 * What the teacher may do to the clock and the step (architecture 3.3). Every change
 * bumps `seq`, so a nudge computed against the old clock dies quietly. A press that
 * asks for what already is (a second tap, a part that opened by itself) succeeds.
 */

export type MoveResult =
	/** `entered`: this press moved the class, so this caller runs the work the new part owes. */
	| { ok: true; entered: boolean; game: ClassNeedsGame }
	| { ok: false; reason: NeedsRefusal | 'no-game' };

/** Not a refusal the teacher sees: the game already stands where she asked. */
export const ALREADY = 'already';

/** One conditional change of a live game, as every press of the teacher. */
export async function move(
	firestore: Firestore,
	mainId: string,
	now: number,
	decide: (game: ClassNeedsGame) => Decision<string>,
): Promise<MoveResult> {
	const result = await changeGame(firestore, mainId, now, (game) =>
		isLive(game) ? decide(game) : { refusal: NEEDS_REFUSAL.notLive },
	);
	if (result.changed) {
		return { ok: true, entered: result.change.stepIndex !== undefined, game: result.game };
	}

	return result.refusal === ALREADY && result.game
		? { ok: true, entered: false, game: result.game }
		: { ok: false, reason: result.refusal };
}

/** Her first press: the wait ends and the countdown runs. */
export function startGame(firestore: Firestore, mainId: string, now: number): Promise<MoveResult> {
	return move(firestore, mainId, now, (game) =>
		waitsForTeacher(partAt(game).part) ? { change: advanced(game, now) } : { refusal: ALREADY },
	);
}

export type ClockPress = 'stopClock' | 'runClock' | 'addMinute';

const CLOCK_PRESS: Record<
	ClockPress,
	{ press: (clock: GameClock, now: number) => GameClock; already?: string }
> = {
	stopClock: { press: stopClock, already: CLOCK_STATE.stopped },
	runClock: { press: runClock, already: CLOCK_STATE.running },
	addMinute: { press: addMinute },
};

export function pressClock(
	firestore: Firestore,
	mainId: string,
	action: ClockPress,
	now: number,
): Promise<MoveResult> {
	const { press, already } = CLOCK_PRESS[action];

	return move(firestore, mainId, now, (game) => {
		const clock = press(game.clock, now);
		if (clock !== game.clock) {
			const stood = action === 'runClock' ? stoodTime(game, now) : {};

			return { change: { ...stood, clock, seq: game.seq + 1 } };
		}

		return { refusal: game.clock.state === already ? ALREADY : NEEDS_REFUSAL.notNow };
	});
}

/** Timed parts she may end early: the explanation, a round once everyone has spoken, the choice of a question, and the rating's first two. */
const ENDED_EARLY: readonly string[] = [
	NEEDS_PART.explain,
	NEEDS_PART.round,
	NEEDS_PART.ask,
	NEEDS_PART.rate,
	NEEDS_PART.improve,
];

/** Parts she may end early: one that waits for her, and the timed ones above. */
const endsByTeacher = ({ key, until }: GamePlanPart): boolean =>
	until === PART_UNTIL.teacher || ENDED_EARLY.includes(key);

/** Ends a part early and opens the next one of the same step. */
export function openPart(
	firestore: Firestore,
	mainId: string,
	expectedSeq: number,
	now: number,
): Promise<MoveResult> {
	return move(firestore, mainId, now, (game) => {
		if (game.seq !== expectedSeq) return { refusal: ALREADY };

		return endsByTeacher(partAt(game).part)
			? { change: advanced(game, now) }
			: { refusal: NEEDS_REFUSAL.notNow };
	});
}

/**
 * Any step, back or forward, with its full time. Moving back deletes nothing. A repeated
 * tap or a retry finds the class already there and leaves its clock alone.
 */
export async function goToStep(
	firestore: Firestore,
	mainId: string,
	stepIndex: number,
	expectedSeq: number,
	now: number,
	handlers: HandlerOf = handlerOf,
): Promise<MoveResult> {
	const game = (await needsGameRef(firestore, mainId).get()).data() as ClassNeedsGame | undefined;
	if (!game) return { ok: false, reason: 'no-game' };
	const entry = entryOf(game.plan, stepIndex);
	if (!entry) return { ok: false, reason: NEEDS_REFUSAL.notNow };
	const reason = await handlers(game.plan.steps[stepIndex]).refusal?.({
		firestore,
		mainId,
		game,
		now,
	});
	if (reason) return { ok: false, reason };

	return move(firestore, mainId, now, (current) =>
		current.stepIndex === stepIndex && current.seq !== expectedSeq
			? { refusal: ALREADY }
			: { change: movedTo(current, entry, now, handlers) },
	);
}
