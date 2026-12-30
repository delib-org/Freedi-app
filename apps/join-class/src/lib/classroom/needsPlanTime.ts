import {
	NEEDS_PART,
	NEEDS_STEP_KEY,
	PLAN_FIT_MAX_MINUTES,
	PLAN_FIT_MIN_MINUTES,
	buildNeedsPlan,
	planTotalSeconds,
} from '@freedi/shared-types';
import type { ClassGameSnapshot } from '@freedi/shared-types';

/**
 * The time of a needs game as the teacher plans it (planning IA 7.1): one row per step, the
 * total, and the line that says whether it fits a school lesson. Pure. Lengths come from the
 * plan the server will build (`buildNeedsPlan`), so the total here is the total the class plays.
 */

const SECONDS_PER_MINUTE = 60;

/** The steps with a speaking round, where every student gets the same time. */
export const ROUND_STEP_KEYS: readonly string[] = [
	NEEDS_STEP_KEY.guiding,
	NEEDS_STEP_KEY.needs,
	NEEDS_STEP_KEY.groupProposal,
];

export interface StepRow {
	key: string;
	/** From 1, the number the teacher sees. */
	number: number;
	/** Whole step, in seconds, as the class will spend it. */
	seconds: number;
	/** Round steps only: the speaking round (group size x each one's time), computed. */
	roundSeconds?: number;
	/** The investigation questions only: the time to choose one, in each round, typed. */
	askSeconds?: number;
	/** The two round steps where the class writes: the writing time, typed. */
	writeSeconds?: number;
	/** The rating only: its three timed parts, each typed. */
	rateSeconds?: number;
	improveSeconds?: number;
	rateAgainSeconds?: number;
	/** What the teacher typed for this step, if anything. */
	note: string;
	/** The step's own length is typed by her (every step without a speaking round or parts of its own). */
	lengthEditable: boolean;
}

/** "2:00", "0:30", "11:00". */
export function clockText(seconds: number): string {
	const whole = Math.max(0, Math.round(seconds));
	const secs = whole % SECONDS_PER_MINUTE;

	return `${Math.floor(whole / SECONDS_PER_MINUTE)}:${String(secs).padStart(2, '0')}`;
}

/** Rows of the step list, in the fixed order of the kind, from the snapshot. */
export function stepRowsOf(snapshot: ClassGameSnapshot): StepRow[] {
	const plan = buildNeedsPlan(snapshot);
	const noteOf = new Map((snapshot.steps ?? []).map((s) => [s.key, s.teacherNote ?? '']));

	return plan.steps.map((step, index): StepRow => {
		const total = step.parts.reduce((sum, part) => sum + part.seconds, 0);
		const base: StepRow = {
			key: step.key,
			number: index + 1,
			seconds: total,
			note: noteOf.get(step.key) ?? '',
			lengthEditable: !ROUND_STEP_KEYS.includes(step.key) && step.key !== NEEDS_STEP_KEY.rate,
		};
		const secondsOf = (key: string): number | undefined =>
			step.parts.find((part) => part.key === key)?.seconds;
		if (step.key === NEEDS_STEP_KEY.rate) {
			base.rateSeconds = secondsOf(NEEDS_PART.rate) ?? 0;
			base.improveSeconds = secondsOf(NEEDS_PART.improve) ?? 0;
			base.rateAgainSeconds = secondsOf(NEEDS_PART.rateAgain) ?? 0;
		}
		if (ROUND_STEP_KEYS.includes(step.key)) {
			base.roundSeconds = secondsOf(NEEDS_PART.round) ?? 0;
			base.askSeconds = secondsOf(NEEDS_PART.ask);
			base.writeSeconds = secondsOf(NEEDS_PART.write);
		}

		return base;
	});
}

/** The whole game, in seconds: every timed part of every step. */
export function totalSecondsOf(snapshot: ClassGameSnapshot): number {
	return planTotalSeconds(buildNeedsPlan(snapshot));
}

export type FitKind = 'fits' | 'long' | 'short';

export interface Fit {
	kind: FitKind;
	/** Whole minutes past the range (long, short); 0 when it fits. */
	minutes: number;
}

/** Whether the total fits a lesson of 35 to 40 minutes. Over 40 is a warning, never a gap. */
export function fitOf(totalSeconds: number): Fit {
	const minutes = totalSeconds / SECONDS_PER_MINUTE;
	if (minutes > PLAN_FIT_MAX_MINUTES) {
		return { kind: 'long', minutes: Math.ceil(minutes - PLAN_FIT_MAX_MINUTES) };
	}
	if (minutes < PLAN_FIT_MIN_MINUTES) {
		return { kind: 'short', minutes: Math.ceil(PLAN_FIT_MIN_MINUTES - minutes) };
	}

	return { kind: 'fits', minutes: 0 };
}

/** Whole minutes for "סך הכול", with a half when there is one: 38.5 -> "38.5", 38 -> "38". */
export function minutesText(seconds: number): string {
	const halves = Math.round((seconds / SECONDS_PER_MINUTE) * 2) / 2;

	return Number.isInteger(halves) ? String(halves) : halves.toFixed(1);
}

/** How a time moves when "−" or "+" is pressed, and how far. */
export interface TimeRange {
	min: number;
	max: number;
	by: number;
}

/** How long each student speaks, the same in every speaking round. */
export const SPEAK_RANGE: TimeRange = { min: 30, max: 180, by: 15 };
/** The length of a step, the writing time, and the time to choose a question. */
export const LENGTH_RANGE: TimeRange = { min: 30, max: 15 * SECONDS_PER_MINUTE, by: 30 };

/** The time after one press: the next round value in that direction, inside the range. */
export function timeAfter(seconds: number, direction: 1 | -1, { min, max, by }: TimeRange): number {
	const steps = seconds / by;
	const next = direction > 0 ? Math.floor(steps) + 1 : Math.ceil(steps) - 1;

	return Math.min(max, Math.max(min, next * by));
}
