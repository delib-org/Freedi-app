/**
 * The last game this phone was in, so that a student who lands on the front door again (the
 * browser dropped the tab, or they opened the installed app) can go back without the code.
 * Only its id, its title and the time are kept. Nothing jumps there by itself: a phone may
 * have changed hands.
 */

export interface LastGame {
	mainId: string;
	title: string;
	enteredAt: number;
}

/** A game entered longer ago than this is not offered. */
export const LAST_GAME_TTL_MS = 24 * 60 * 60 * 1000;

const KEY = 'joinClass.lastGame';

export function rememberGame(mainId: string, title: string, now: number = Date.now()): void {
	try {
		const game: LastGame = { mainId, title, enteredAt: now };
		localStorage.setItem(KEY, JSON.stringify(game));
	} catch {
		// Storage blocked: the door simply has nothing to offer.
	}
}

export function forgetGame(): void {
	try {
		localStorage.removeItem(KEY);
	} catch {
		// Storage blocked: there was nothing to remove.
	}
}

export function lastGame(now: number = Date.now()): LastGame | null {
	try {
		const raw = localStorage.getItem(KEY);
		const game = raw ? (JSON.parse(raw) as Partial<LastGame>) : null;
		if (!game || typeof game.mainId !== 'string' || typeof game.enteredAt !== 'number') return null;
		if (now - game.enteredAt > LAST_GAME_TTL_MS) return null;

		return { mainId: game.mainId, title: game.title ?? '', enteredAt: game.enteredAt };
	} catch {
		return null;
	}
}
