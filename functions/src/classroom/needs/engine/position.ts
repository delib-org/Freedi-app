import {
	CLOCK_STATE,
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
	PlanPosition,
} from '@freedi/shared-types';
import { handlerOf } from '../steps';
import type { HandlerOf } from '../steps';
import type { GameChange } from './gameRef';
import { isLive } from './live';
import { partAt } from './partAt';

/** Pure: what the game doc becomes when the class moves, pauses or goes on. */

/** An untimed part that only the teacher's press ends: the wait before the game. */
export const waitsForTeacher = (part: GamePlanPart): boolean =>
	part.seconds === 0 && part.until === PART_UNTIL.teacher;

type HeldClock = Pick<GameChange, 'clock' | 'clockHeld'>;

/**
 * When a stopped clock goes on, run again or left behind by a move: the time it stood is added to
 * the game's total, so game time (shared `gameTimeOf`) goes on where it stopped.
 */
export function stoodTime(game: ClassNeedsGame, now: number): Pick<GameChange, 'stoppedMs'> {
	const { state, stoppedAt } = game.clock;
	if (state !== CLOCK_STATE.stopped || stoppedAt === undefined) return {};

	return { stoppedMs: (game.stoppedMs ?? 0) + Math.max(0, now - stoppedAt) };
}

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
		return {
			...change,
			...stoodTime(game, now),
			clock: runClock(game.clock, now),
			clockHeld: undefined,
		};
	}

	return change;
}

/** Steps still owed a close after a move: the one left forward, and any owed before it that is not entered again. */
function closesAfter(game: ClassNeedsGame, to: PlanPosition, handlers: HandlerOf): number[] {
	const owed = game.work?.status === WORK_STATUS.running ? (game.work.closesSteps ?? []) : [];
	const left = handlers(game.plan.steps[game.stepIndex]).close ? [game.stepIndex] : [];

	return [...new Set([...owed, ...left])].filter((stepIndex) => stepIndex < to.stepIndex);
}

/** Coming from another step to the start of this one, the step may choose where the class lands. */
function landing(game: ClassNeedsGame, to: PlanPosition, handlers: HandlerOf): PlanPosition {
	if (to.stepIndex === game.stepIndex || to.partIndex !== 0) return to;
	const step = game.plan.steps[to.stepIndex];
	const key = handlers(step).landsOn?.(game);
	const partIndex = key ? step.parts.findIndex((part) => part.key === key) : 0;

	return partIndex > 0 ? { ...to, partIndex } : to;
}

/** The class at another part, with its full time. Leaving a step forward owes that step its close. */
export function movedTo(
	game: ClassNeedsGame,
	asked: PlanPosition,
	now: number,
	handlers: HandlerOf = handlerOf,
): GameChange {
	const to = landing(game, asked, handlers);
	const { step, part } = partAt({ plan: game.plan, ...to });
	const clock = clockForPart(part, now);
	const closesSteps = closesAfter(game, to, handlers);
	const closes = closesSteps.length > 0;
	const works =
		(part.until === PART_UNTIL.work && part.seconds === 0) ||
		(handlers(step).worksDuring ?? []).includes(part.key);

	return {
		// Results are of the visit that counted them: gone when the class leaves or counts again.
		...(to.stepIndex !== game.stepIndex || to.partIndex === 0
			? { results: undefined, podium: undefined }
			: {}),
		...handlers(step).opens?.(game, part.key, to),
		stepIndex: to.stepIndex,
		partIndex: to.partIndex,
		seq: game.seq + 1,
		enteredAt: now,
		// A new visit of a step voids the turns and pens of the one before; its parts share it.
		...(to.stepIndex !== game.stepIndex || to.partIndex === 0 ? { stepEnteredAt: now } : {}),
		...stoodTime(game, now),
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
		: {
				...stoodTime(game, now),
				clock: overClock(game.clock, now),
				seq: game.seq + 1,
				work: undefined,
			};
}

/** Where a teacher's move to a step lands: her press is also the press an opening wait asks for. */
export function entryOf(plan: GamePlan, stepIndex: number): PlanPosition | null {
	const first = firstPosition(plan, stepIndex);
	if (!first) return null;
	const { parts } = plan.steps[stepIndex];

	return waitsForTeacher(parts[0]) && parts.length > 1 ? { stepIndex, partIndex: 1 } : first;
}
