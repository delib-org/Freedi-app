/** What the digits show, and when they turn orange-red. */

const SECOND_MS = 1000;
const WARN_MIN_MS = 10 * SECOND_MS;
const WARN_MAX_MS = 30 * SECOND_MS;
const WARN_SHARE = 0.1;

/** m:ss, rounded UP so the clock reads 0:01 until the very end, never 0:00 early. */
export function formatClock(ms: number): string {
	const totalSeconds = Math.max(0, Math.ceil(ms / SECOND_MS));
	const minutes = Math.floor(totalSeconds / 60);
	const seconds = totalSeconds % 60;

	return `${minutes}:${seconds.toString().padStart(2, '0')}`;
}

/** The last 10 s, or the last 10% of a long turn, never more than 30 s. */
export function warnThresholdMs(turnMs: number): number {
	return Math.min(WARN_MAX_MS, Math.max(WARN_MIN_MS, turnMs * WARN_SHARE));
}

export function isLastStretch(remainingMs: number, turnMs: number): boolean {
	return remainingMs > 0 && remainingMs <= warnThresholdMs(turnMs);
}
