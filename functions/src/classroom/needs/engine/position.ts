import {
	CLOCK_STATE,
	NEEDS_GAME_STATUS,
	PART_UNTIL,
	WORK_STATUS,
	clockForPart,
	firstPosition,
	nextPosition,
	overClock,
	runClock,
	stopClock,
} from '@freedi/shared-types';
import type {
	ClassNeedsGame,
	GameClock,
	GamePlan,
	GamePlanPart,
	GamePlanStep,
	PlanPosition,
} from '@freedi/shared-types';
import { handlerOf } from '../steps';
import type { HandlerOf } from '../steps';
import type { GameChange } from './gameRef';

/** Pure: what the game doc becomes when the class moves, pauses or goes on. */

export const isLive = (game: Pick<ClassNeedsGame, 'status'>): boolean =>
	game.status === NEEDS_GAME_STATUS.live;

/** An untimed part that only the teacher's press ends: the wait before the game. */
export const waitsForTeacher = (part: GamePlanPart): boolean =>
	part.seconds === 0 && part.until === PART_UNTIL.teacher;

export function partAt(game: Pick<ClassNeedsGame, 'plan' | 'stepIndex' | 'partIndex'>): {
	step: GamePlanStep;
	part: GamePlanPart;
} {
	const step = game.plan.steps[game.stepIndex];

	return { step, part: step.parts[game.partIndex] };
}

type HeldClock = Pick<GameChange, 'clock' | 'clockHeld'>;

/** Stops a running clock because the lesson stands, and remembers that the teacher did not do it. */
export function heldClock(clock: GameClock, now: number): HeldClock {
	return clock.state === CLOCK_STATE.running
		? { clock: stopClock(clock, now), clockHeld: true }
		: { clock, clockHeld: undefined };
}

/** The change when the lesson's status changes: a paused or ended game stands, a live one goes on. */
export function statusChange(game: ClassNeedsGame, status: string, now: number): GameChange {
	const wasLive = isLive(game);
	const willBeLive = isLive({ status });
	const change: GameChange = { status, seq: game.seq + 1 };
	if (wasLive && !willBeLive) return { ...change, ...heldClock(game.clock, now) };
	if (!wasLive && willBeLive && game.clockHeld) {
		return { ...change, clock: runClock(game.clock, now), clockHeld: undefined };
	}

	return change;
}

/** Steps still owed a close after a move: the one left forward, and any owed before it that is not entered again. */
function closesAfter(game: ClassNeedsGame, to: PlanPosition, handlers: HandlerOf): number[] {
	const owed = game.work?.status === WORK_STATUS.running ? (game.work.closesSteps ?? []) : [];
	const left = handlers(game.plan.steps[game.stepIndex]).close ? [game.stepIndex] : [];

	return [...new Set([...owed, ...left])].filter((stepIndex) => stepIndex < to.stepIndex);
}

/** The class at another part, with its full time. Leaving a step forward owes that step its close. */
export function movedTo(
	game: ClassNeedsGame,
	to: PlanPosition,
	now: number,
	handlers: HandlerOf = handlerOf,
): GameChange {
	const { step, part } = partAt({ plan: game.plan, ...to });
	const clock = clockForPart(part, now);
	const closesSteps = closesAfter(game, to, handlers);
	const closes = closesSteps.length > 0;
	const works =
		(part.until === PART_UNTIL.work && part.seconds === 0) ||
		(handlers(step).worksDuring ?? []).includes(part.key);

	return {
		stepIndex: to.stepIndex,
		partIndex: to.partIndex,
		seq: game.seq + 1,
		...(isLive(game) ? { clock, clockHeld: undefined } : heldClock(clock, now)),
		work:
			closes || works
				? {
						key: `${step.key}.${part.key}`,
						status: WORK_STATUS.running,
						startedAt: now,
						attempt: 1,
						...(closes ? { closesSteps } : {}),
					}
				: undefined,
	};
}

/** The change when the current part ends at `now`. At the end of the plan only the clock ends. */
export function advanced(
	game: ClassNeedsGame,
	now: number,
	handlers: HandlerOf = handlerOf,
): GameChange {
	const next = nextPosition(game.plan, game.stepIndex, game.partIndex);

	return next
		? movedTo(game, next, now, handlers)
		: { clock: overClock(game.clock, now), seq: game.seq + 1, work: undefined };
}

/** Where a teacher's move to a step lands: her press is also the press an opening wait asks for. */
export function entryOf(plan: GamePlan, stepIndex: number): PlanPosition | null {
	const first = firstPosition(plan, stepIndex);
	if (!first) return null;
	const { parts } = plan.steps[stepIndex];

	return waitsForTeacher(parts[0]) && parts.length > 1 ? { stepIndex, partIndex: 1 } : first;
}
