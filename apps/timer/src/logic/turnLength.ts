/** Turn lengths, in whole seconds. One tap on a preset, or ±15 s for anything else. */

export const PRESET_SECONDS: readonly number[] = [30, 60, 120, 180, 300, 600];
export const STEP_SECONDS = 15;
export const MIN_SECONDS = 15;
export const MAX_SECONDS = 30 * 60;
export const DEFAULT_SECONDS = 60;

export function clampTurnLength(seconds: number): number {
	if (!Number.isFinite(seconds)) return DEFAULT_SECONDS;

	return Math.min(MAX_SECONDS, Math.max(MIN_SECONDS, Math.round(seconds)));
}

/** Step to the next multiple of STEP_SECONDS, so 0:50 + 15 lands on 1:00, not 1:05. */
export function stepTurnLength(seconds: number, direction: 1 | -1): number {
	const base = clampTurnLength(seconds);
	const snapped =
		direction === 1
			? Math.floor(base / STEP_SECONDS) * STEP_SECONDS + STEP_SECONDS
			: Math.ceil(base / STEP_SECONDS) * STEP_SECONDS - STEP_SECONDS;

	return clampTurnLength(snapped);
}
