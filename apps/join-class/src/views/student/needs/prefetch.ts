import m from 'mithril';
import { captureException } from '@/lib/sentry';
import { LAZY_SCREENS, isScreenKey, isScreenLoaded, loadScreen } from './registry';
import type { ScreenKey } from './registry';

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
	return { done: LAZY_SCREENS.filter(isScreenLoaded).length, total: LAZY_SCREENS.length };
}

export function isGameLoaded(): boolean {
	return LAZY_SCREENS.every(isScreenLoaded);
}

const pause = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

async function loadWithRetry(type: ScreenKey): Promise<void> {
	for (let attempt = 1; ; attempt++) {
		try {
			return await loadScreen(type);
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
		for (const type of LAZY_SCREENS) {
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
export function fetchScreen(type: string): void {
	if (!isScreenKey(type) || asked.has(type)) return;
	asked.add(type);
	void loadWithRetry(type)
		.then(() => m.redraw())
		.catch((error: unknown) => {
			captureException(error, { operation: 'needs.fetchScreen', step: type });
		})
		.finally(() => asked.delete(type));
}
