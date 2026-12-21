import type { ClassNeedsGame } from '@freedi/shared-types';

/**
 * The last game doc this device saw, so a reload paints the frame before any network answer.
 * It holds no name, no side and no sentence of one student. One game is kept.
 */

const CACHE_KEY = 'joinClass.needsGame';

export function readCachedGame(mainId: string): ClassNeedsGame | null {
	try {
		const raw = localStorage.getItem(CACHE_KEY);
		const game = raw ? (JSON.parse(raw) as Partial<ClassNeedsGame>) : null;

		return game?.mainId === mainId && game.plan && game.clock ? (game as ClassNeedsGame) : null;
	} catch {
		// Storage blocked or a broken entry: the listener brings the game.
		return null;
	}
}

export function cacheGame(game: ClassNeedsGame): void {
	try {
		localStorage.setItem(CACHE_KEY, JSON.stringify(game));
	} catch {
		// Storage blocked or full: only the first paint after a reload is slower.
	}
}
