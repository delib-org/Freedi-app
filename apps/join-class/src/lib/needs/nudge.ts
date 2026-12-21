import { CLOCK_STATE, NEEDS_GAME_STATUS } from '@freedi/shared-types';
import type { ClassNeedsGame, ClassNeedsResponse } from '@freedi/shared-types';

/**
 * "The time is up" (architecture 3.2). Every device holds one timer for the part on screen.
 * When it fires and the game doc still shows the same `seq`, the device asks the server to
 * move the class. The server decides by its own clock, so an early or a repeated call does
 * no harm. A device whose class already moved never calls.
 */

const RETRY_BASE_MS = 2_000;
const RETRY_MAX_MS = 15_000;
/** Longest wait of one timer: a phone that slept, or a corrected clock, is looked at again. */
const RECHECK_MS = 30_000;

export type NudgeGame = Pick<ClassNeedsGame, 'seq' | 'status' | 'clock'>;

export interface NudgerDeps {
	/** Wait after `endsAt`: 0 on the teacher's screen, a spread on phones. */
	delayMs: number;
	/** Server time. */
	now: () => number;
	call: (expectedSeq: number) => Promise<ClassNeedsResponse>;
	setTimer?: (run: () => void, ms: number) => ReturnType<typeof setTimeout>;
	clearTimer?: (timer: ReturnType<typeof setTimeout>) => void;
}

export interface Nudger {
	/** Call it with every new state of the game. */
	watch: (game: NudgeGame | null) => void;
	stop: () => void;
}

function runs(game: NudgeGame): boolean {
	return game.status === NEEDS_GAME_STATUS.live && game.clock.state === CLOCK_STATE.running;
}

export function createNudger(deps: NudgerDeps): Nudger {
	const setTimer = deps.setTimer ?? ((run, ms) => setTimeout(run, ms));
	const clearTimer = deps.clearTimer ?? ((timer) => clearTimeout(timer));
	let current: NudgeGame | null = null;
	let timer: ReturnType<typeof setTimeout> | null = null;
	let tries = 0;

	function cancel(): void {
		if (timer !== null) clearTimer(timer);
		timer = null;
	}

	function wait(ms: number): void {
		cancel();
		timer = setTimer(fire, ms);
	}

	function waitForEnd(game: NudgeGame): void {
		const left = game.clock.endsAt + deps.delayMs - deps.now();
		wait(Math.min(Math.max(0, left), RECHECK_MS));
	}

	function fire(): void {
		timer = null;
		const game = current;
		if (!game || !runs(game)) return;
		if (deps.now() < game.clock.endsAt + deps.delayMs) {
			waitForEnd(game);

			return;
		}
		// Refused, failed or answered: only a new `seq` ends the asking, and it cancels this timer.
		void deps
			.call(game.seq)
			.catch(() => undefined)
			.then(() => {
				if (current?.seq !== game.seq || timer !== null) return;
				tries += 1;
				wait(Math.min(RETRY_BASE_MS * 2 ** (tries - 1), RETRY_MAX_MS));
			});
	}

	return {
		watch(game) {
			if (game && current?.seq === game.seq && current.status === game.status) {
				current = game;

				return;
			}
			current = game;
			tries = 0;
			cancel();
			if (game && runs(game)) waitForEnd(game);
		},
		stop() {
			current = null;
			cancel();
		},
	};
}
