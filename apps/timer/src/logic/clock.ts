/** What the digits show, and when they turn orange-red. */

const SECOND_MS = 1000;
export const WARN_MS = 30 * SECOND_MS;
/** On a short turn, red never covers more than half of it. */
const WARN_MAX_SHARE = 0.5;

/** m:ss, rounded UP so the clock reads 0:01 until the very end, never 0:00 early. */
export function formatClock(ms: number): string {
	const totalSeconds = Math.max(0, Math.ceil(ms / SECOND_MS));
	const minutes = Math.floor(totalSeconds / 60);
	const seconds = totalSeconds % 60;

	return `${minutes}:${seconds.toString().padStart(2, '0')}`;
}

/** The last 30 s; on a turn of a minute or less, the last half. */
export function warnThresholdMs(turnMs: number): number {
	return Math.min(WARN_MS, turnMs * WARN_MAX_SHARE);
}

export function isLastStretch(remainingMs: number, turnMs: number): boolean {
	return remainingMs > 0 && remainingMs <= warnThresholdMs(turnMs);
}

/** True on the one frame where a running turn enters its last stretch: the moment to bip. */
export function enteredLastStretch(
	previousMs: number,
	remainingMs: number,
	turnMs: number,
): boolean {
	return !isLastStretch(previousMs, turnMs) && isLastStretch(remainingMs, turnMs);
}
