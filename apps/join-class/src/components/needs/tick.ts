import type { GameClock } from '@freedi/shared-types';
import { serverNow } from '@/lib/classroom/serverClock';
import { clockView } from '@/lib/needs/clockView';

const TICK_MS = 250;

/** Calls `onChange` when what is read from the time would be another text; returns the stop. */
export function everyChange(reading: () => string, onChange: () => void): () => void {
	let shown = reading();
	const timer = window.setInterval(() => {
		const now = reading();
		if (now === shown) return;
		shown = now;
		onChange();
	}, TICK_MS);

	return () => window.clearInterval(timer);
}

/** Calls `onChange` when the clock on screen would read something else; returns the stop. */
export function everyClockChange(clockNow: () => GameClock, onChange: () => void): () => void {
	return everyChange(() => {
		const { mode, seconds } = clockView(clockNow(), serverNow());

		return `${mode}:${seconds}`;
	}, onChange);
}
