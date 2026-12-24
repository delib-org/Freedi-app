import { CLOCK_STATE, isEnding, remaining } from '@freedi/shared-types';
import type { GameClock } from '@freedi/shared-types';

/** Pure: what the step clock shows. Every screen draws the same words from the same doc. */

const MS_PER_SECOND = 1000;
const SECONDS_PER_MINUTE = 60;

/** `none`: this part has no time of its own (the wait, or the server working). */
export type ClockMode = 'none' | 'left' | 'ending' | 'stopped' | 'over';

export interface ClockView {
	mode: ClockMode;
	/** Whole seconds left, rounded up: the clock reads 0:00 only when the time is really up. */
	seconds: number;
	/** "2:05", always left to right. */
	digits: string;
	/** Share of the part's time that is left, 0..1. */
	share: number;
}

export function digitsOf(seconds: number): string {
	const minutes = Math.floor(seconds / SECONDS_PER_MINUTE);

	return `${minutes}:${String(seconds % SECONDS_PER_MINUTE).padStart(2, '0')}`;
}

function modeOf(clock: GameClock, now: number, leftMs: number): ClockMode {
	if (clock.state === CLOCK_STATE.idle) return 'none';
	if (clock.state === CLOCK_STATE.stopped) return 'stopped';
	if (clock.state === CLOCK_STATE.over || leftMs === 0) return 'over';

	return isEnding(clock, now) ? 'ending' : 'left';
}

export function clockView(clock: GameClock, now: number): ClockView {
	const leftMs = remaining(clock, now);
	const total = clock.plannedMs + clock.addedMs;
	const seconds = Math.ceil(leftMs / MS_PER_SECOND);

	return {
		mode: modeOf(clock, now, leftMs),
		seconds,
		digits: digitsOf(seconds),
		share: total > 0 ? Math.min(1, leftMs / total) : 0,
	};
}
