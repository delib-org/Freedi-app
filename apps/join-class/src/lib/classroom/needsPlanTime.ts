import {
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
/** The smallest step the length lists move by. */
export const LENGTH_STEP_SECONDS = 30;
export const MIN_LENGTH_SECONDS = 30;
export const MAX_LENGTH_SECONDS = 15 * SECONDS_PER_MINUTE;
export const MAX_WRITE_SECONDS = 15 * SECONDS_PER_MINUTE;
const MAX_SPEAK_CHOICE_SECONDS = 180;
const SPEAK_STEP_SECONDS = 15;
const MIN_SPEAK_CHOICE_SECONDS = 30;

/** The two steps made of a speaking round and a writing time. */
export const ROUND_STEP_KEYS: readonly string[] = [
	NEEDS_STEP_KEY.needs,
	NEEDS_STEP_KEY.groupProposal,
];

export interface StepRow {
	key: string;
	/** 1..9, the number the teacher sees. */
	number: number;
	/** Whole step, in seconds, as the class will spend it. */
	seconds: number;
	/** Round steps only: the speaking round (group size x each one's time), computed. */
	roundSeconds?: number;
	/** Round steps only: the writing time, typed. */
	writeSeconds?: number;
	/** What the teacher typed for this step, if anything. */
	note: string;
	/** The step's own length is typed by her (every step but the two round ones). */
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
			lengthEditable: !ROUND_STEP_KEYS.includes(step.key),
		};
		if (ROUND_STEP_KEYS.includes(step.key)) {
			const round = step.parts.find((part) => part.key === 'round')?.seconds ?? 0;
			base.roundSeconds = round;
			base.writeSeconds = total - round;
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

function range(from: number, to: number, step: number, keep: number): number[] {
	const values: number[] = [];
	for (let v = from; v <= to; v += step) values.push(v);
	if (!values.includes(keep)) values.push(keep);

	return values.sort((a, b) => a - b);
}

/** The lengths the step list offers (a length typed before stays in the list). */
export function lengthChoices(current: number): number[] {
	return range(MIN_LENGTH_SECONDS, MAX_LENGTH_SECONDS, LENGTH_STEP_SECONDS, current);
}

/** The writing times of the two round steps. */
export function writeChoices(current: number): number[] {
	return range(MIN_LENGTH_SECONDS, MAX_WRITE_SECONDS, LENGTH_STEP_SECONDS, current);
}

/** How long each student speaks. */
export function speakChoices(current: number): number[] {
	return range(MIN_SPEAK_CHOICE_SECONDS, MAX_SPEAK_CHOICE_SECONDS, SPEAK_STEP_SECONDS, current);
}
