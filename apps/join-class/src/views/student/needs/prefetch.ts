import m from 'mithril';
import { isGameStepType } from '@freedi/shared-types';
import type { GameStepType } from '@freedi/shared-types';
import { captureException } from '@/lib/sentry';
import { LAZY_STEP_TYPES, isStepLoaded, loadStepScreen } from './registry';

/**
 * Brings the code of every later step while the student waits, one after the other. Not held
 * back by "save data": the clock moves the class, so a phone without the next screen is left behind.
 */

const RETRY_MS = 3_000;
const MAX_TRIES = 5;

interface Progress {
	done: number;
	total: number;
}

/** Counted from what is really here, so a second try never counts a step twice. */
export function loadProgress(): Progress {
	return { done: LAZY_STEP_TYPES.filter(isStepLoaded).length, total: LAZY_STEP_TYPES.length };
}

export function isGameLoaded(): boolean {
	return LAZY_STEP_TYPES.every(isStepLoaded);
}

const pause = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

async function loadWithRetry(type: GameStepType): Promise<void> {
	for (let attempt = 1; ; attempt++) {
		try {
			return await loadStepScreen(type);
		} catch (error) {
			if (attempt >= MAX_TRIES) throw error;
			await pause(RETRY_MS * attempt);
		}
	}
}

let running: Promise<boolean> | null = null;

/** Resolves true once this phone holds the whole game, false when part of it could not be fetched. */
export function prefetchGame(): Promise<boolean> {
	running ??= (async () => {
		for (const type of LAZY_STEP_TYPES) {
			try {
				await loadWithRetry(type);
				m.redraw();
			} catch (error) {
				captureException(error, { operation: 'needs.prefetchGame', step: type });
			}
		}
		// A step that is still missing is asked for again when the class gets there.
		if (!isGameLoaded()) running = null;

		return isGameLoaded();
	})();

	return running;
}

const asked = new Set<string>();

/** The class is at a step whose code has not come yet: bring that one first. */
export function fetchStepScreen(type: string): void {
	if (!isGameStepType(type) || asked.has(type)) return;
	asked.add(type);
	void loadWithRetry(type)
		.then(() => m.redraw())
		.catch((error: unknown) => {
			captureException(error, { operation: 'needs.fetchStepScreen', step: type });
		})
		.finally(() => asked.delete(type));
}
