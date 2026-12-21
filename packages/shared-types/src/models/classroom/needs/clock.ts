import { InferOutput, number, object, optional, string } from 'valibot';
import type { GamePlan, GamePlanPart } from './gamePlan';

/**
 * Needs game: the server-owned step clock (architecture 3.1). Pure maths on server
 * time only. Every function takes `now`; none reads a clock. A phone passes
 * `Date.now() + serverOffset`, the server passes its own `Date.now()`.
 */

export const CLOCK_STATE = {
	idle: 'idle',
	running: 'running',
	stopped: 'stopped',
	over: 'over',
} as const;

/** One minute, what the teacher's "+ דקה" adds. */
export const ADD_MINUTE_MS = 60_000;
/** A nudge this much before `endsAt` is still refused: a fast phone clock cannot move the class early. */
export const EARLY_MS = 250;
/** A phone nudges at `endsAt` + this + a spread, so the first move reaches the others first. */
export const NUDGE_BASE_DELAY_MS = 400;
export const NUDGE_SPREAD_MS = 2_000;
/** The sweep moves a part that is over by more than this. */
export const SWEEP_GRACE_MS = 5_000;
/** The last seconds of a part read "finishing" on screen. */
export const ENDING_MS = 10_000;

/** `state` is a plain string on the wire (see gamePlan.ts). */
export const GameClockSchema = object({
	state: string(),
	/** Server moment the current part started (shifted when the clock is run again). */
	partStartedAt: number(),
	/** Server moment the current part ends. */
	endsAt: number(),
	stoppedAt: optional(number()),
	plannedMs: number(),
	/** Sum of "+ דקה" in this part. */
	addedMs: number(),
});
export type GameClock = InferOutput<typeof GameClockSchema>;

/** Where the game is: a step and a part inside it. */
export interface PlanPosition {
	stepIndex: number;
	partIndex: number;
}

/** A clock that does not run: before the teacher starts, or in an untimed part. */
export function idleClock(plannedMs: number = 0): GameClock {
	return { state: CLOCK_STATE.idle, partStartedAt: 0, endsAt: 0, plannedMs, addedMs: 0 };
}

export function startClock(plannedMs: number, now: number): GameClock {
	return {
		state: CLOCK_STATE.running,
		partStartedAt: now,
		endsAt: now + plannedMs,
		plannedMs,
		addedMs: 0,
	};
}

export function overClock(clock: GameClock, now: number): GameClock {
	const over: GameClock = {
		...clock,
		state: CLOCK_STATE.over,
		endsAt: Math.min(clock.endsAt, now),
	};
	delete over.stoppedAt;

	return over;
}

/** The clock of a part entered at `now`: running for a timed part, idle for an untimed one. */
export function clockForPart(part: GamePlanPart, now: number): GameClock {
	return part.seconds > 0 ? startClock(part.seconds * 1000, now) : idleClock(0);
}

/** Milliseconds left in the part. Idle shows the planned length; over shows 0. */
export function remaining(clock: GameClock, now: number): number {
	switch (clock.state) {
		case CLOCK_STATE.running:
			return Math.max(0, clock.endsAt - now);
		case CLOCK_STATE.stopped:
			return Math.max(0, clock.endsAt - (clock.stoppedAt ?? now));
		case CLOCK_STATE.idle:
			return clock.plannedMs;
		default:
			return 0;
	}
}

/** The moment time is measured at: frozen at `stoppedAt` while the clock stands. */
export function effectiveNow(clock: GameClock, now: number): number {
	return clock.state === CLOCK_STATE.stopped ? (clock.stoppedAt ?? now) : now;
}

/** The teacher's "stop the clock". Only a running clock stops. */
export function stopClock(clock: GameClock, now: number): GameClock {
	if (clock.state !== CLOCK_STATE.running) return clock;

	return { ...clock, state: CLOCK_STATE.stopped, stoppedAt: now };
}

/** Run a stopped clock again: the time that passed while stopped is not lost. */
export function runClock(clock: GameClock, now: number): GameClock {
	if (clock.state !== CLOCK_STATE.stopped) return clock;
	const shift = Math.max(0, now - (clock.stoppedAt ?? now));

	return {
		state: CLOCK_STATE.running,
		partStartedAt: clock.partStartedAt + shift,
		endsAt: clock.endsAt + shift,
		plannedMs: clock.plannedMs,
		addedMs: clock.addedMs,
	};
}

/** "+ דקה": works while running or stopped; an idle or finished part has no end to move. */
export function addMinute(clock: GameClock): GameClock {
	if (clock.state !== CLOCK_STATE.running && clock.state !== CLOCK_STATE.stopped) return clock;

	return { ...clock, endsAt: clock.endsAt + ADD_MINUTE_MS, addedMs: clock.addedMs + ADD_MINUTE_MS };
}

/** True when the part's time is up and a nudge may move the class. Only a running clock is ever due. */
export function isDue(clock: GameClock, now: number, earlyMs: number = EARLY_MS): boolean {
	return clock.state === CLOCK_STATE.running && now >= clock.endsAt - earlyMs;
}

/** True when the sweep should move the part: over by more than the grace. */
export function isOverdue(
	clock: GameClock,
	now: number,
	graceMs: number = SWEEP_GRACE_MS,
): boolean {
	return clock.state === CLOCK_STATE.running && now >= clock.endsAt + graceMs;
}

/** The last seconds of a running or stopped part: "מסיימים". */
export function isEnding(clock: GameClock, now: number): boolean {
	if (clock.state !== CLOCK_STATE.running && clock.state !== CLOCK_STATE.stopped) return false;
	const left = remaining(clock, now);

	return left > 0 && left <= ENDING_MS;
}

/** Next part of the step, else the first part of the next step, else null (the plan is over). */
export function nextPosition(
	plan: Pick<GamePlan, 'steps'>,
	stepIndex: number,
	partIndex: number,
): PlanPosition | null {
	const step = plan.steps[stepIndex];
	if (!step) return null;
	if (partIndex + 1 < step.parts.length) return { stepIndex, partIndex: partIndex + 1 };
	for (let i = stepIndex + 1; i < plan.steps.length; i++) {
		if (plan.steps[i].parts.length > 0) return { stepIndex: i, partIndex: 0 };
	}

	return null;
}

/** First part of a step, for a teacher's move to that step. Null for a step that is not in the plan. */
export function firstPosition(
	plan: Pick<GamePlan, 'steps'>,
	stepIndex: number,
): PlanPosition | null {
	return plan.steps[stepIndex]?.parts.length ? { stepIndex, partIndex: 0 } : null;
}

/**
 * How long a phone waits after `endsAt` before it nudges: a base plus a spread taken
 * from its uid, so thirty phones do not call at the same moment.
 */
export function nudgeDelayMs(uid: string): number {
	let hash = 0;
	for (let i = 0; i < uid.length; i++) hash = (hash * 31 + uid.charCodeAt(i)) >>> 0;

	return NUDGE_BASE_DELAY_MS + (hash % NUDGE_SPREAD_MS);
}
